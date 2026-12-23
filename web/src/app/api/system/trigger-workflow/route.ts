import { NextRequest, NextResponse } from "next/server";
import { AutomationWorkflowId } from "@/types";
import { demoGuard } from "@/lib/demo/guard";
import {
  pruneDeadProcesses,
  recentCompleted,
  runningProcesses,
  SCRIPT_MAP,
  startWorkflow,
  stopWorkflow,
  WorkflowError,
  type RunningWorkflowRecord,
  type WorkflowStreamEvent,
  type WorkflowStreamListener,
} from "@/lib/system/workflow-runner";

export const dynamic = "force-dynamic";

/**
 * GET /api/system/trigger-workflow
 * Returns all currently running local workflows or streams logs for a specific workflow.
 *
 * Query params:
 * - workflow_id: string (optional)
 * - logs: boolean ("true" to fetch buffered live log lines)
 */
export async function GET(request: NextRequest) {
  pruneDeadProcesses();

  const { searchParams } = new URL(request.url);
  const requestedWorkflowId = searchParams.get("workflow_id") as AutomationWorkflowId | null;
  const includeLogs = searchParams.get("logs") === "true";
  const streamLogs = searchParams.get("stream") === "true";

  if (requestedWorkflowId && streamLogs) {
    const encoder = new TextEncoder();
    let cleanup = () => {};

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false;
        let heartbeat: NodeJS.Timeout | null = null;
        let listener: WorkflowStreamListener | null = null;
        let activeRecord: RunningWorkflowRecord | undefined;

        const closeStream = () => {
          if (closed) return;
          closed = true;
          cleanup();
          try {
            controller.close();
          } catch {
            // already closed
          }
        };

        const sendEvent = (evt: WorkflowStreamEvent) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(evt)}\n\n`));
          } catch {
            closeStream();
          }
        };

        cleanup = () => {
          if (heartbeat) {
            clearInterval(heartbeat);
            heartbeat = null;
          }
          if (activeRecord && listener) {
            activeRecord.listeners?.delete(listener);
            listener = null;
          }
          request.signal.removeEventListener("abort", closeStream);
        };

        request.signal.addEventListener("abort", closeStream);

        const running = runningProcesses.get(requestedWorkflowId);
        if (running) {
          activeRecord = running;
          if (!running.listeners) {
            running.listeners = new Set<WorkflowStreamListener>();
          }

          sendEvent({
            type: "init",
            isRunning: true,
            pid: running.pid,
            started_at: running.started_at,
            logs: [...running.logs],
          });

          listener = (evt) => {
            sendEvent(evt);
            if (evt.type === "exit") {
              closeStream();
            }
          };
          running.listeners.add(listener);

          heartbeat = setInterval(() => {
            if (closed) return;
            try {
              controller.enqueue(encoder.encode(": ping\n\n"));
            } catch {
              closeStream();
            }
          }, 20000);
          return;
        }

        const completed = recentCompleted.get(requestedWorkflowId);
        if (completed) {
          sendEvent({
            type: "init",
            isRunning: false,
            pid: completed.pid,
            started_at: completed.started_at,
            completed_at: completed.completed_at,
            exit_code: completed.exit_code,
            logs: [...completed.logs],
          });
          closeStream();
          return;
        }

        sendEvent({
          type: "init",
          isRunning: false,
          logs: [],
        });
        closeStream();
      },
      cancel() {
        cleanup();
      },
    });

    return new NextResponse(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  if (requestedWorkflowId && includeLogs) {
    const running = runningProcesses.get(requestedWorkflowId);
    if (running) {
      return NextResponse.json({
        success: true,
        workflow_id: requestedWorkflowId,
        isRunning: true,
        pid: running.pid,
        started_at: running.started_at,
        logs: running.logs,
      });
    }

    const completed = recentCompleted.get(requestedWorkflowId);
    if (completed) {
      return NextResponse.json({
        success: true,
        workflow_id: requestedWorkflowId,
        isRunning: false,
        pid: completed.pid,
        started_at: completed.started_at,
        completed_at: completed.completed_at,
        exit_code: completed.exit_code,
        logs: completed.logs,
      });
    }

    return NextResponse.json({
      success: true,
      workflow_id: requestedWorkflowId,
      isRunning: false,
      logs: [],
    });
  }

  const active = Array.from(runningProcesses.values()).map((r) => ({
    workflow_id: r.workflow_id,
    pid: r.pid,
    started_at: r.started_at,
    options: r.options,
  }));

  return NextResponse.json({
    success: true,
    runningWorkflows: active,
  });
}

/**
 * POST /api/system/trigger-workflow
 * Spawns a background workflow worker process locally with in-memory live log capture.
 */
export async function POST(request: NextRequest) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    pruneDeadProcesses();

    const body = await request.json().catch(() => ({}));
    const workflowId = body.workflow_id as AutomationWorkflowId;

    if (!workflowId || !SCRIPT_MAP[workflowId]) {
      return NextResponse.json(
        {
          success: false,
          error: `Invalid workflow_id. Expected one of: ${Object.keys(SCRIPT_MAP).join(", ")}`,
        },
        { status: 400 }
      );
    }

    // Options (force defaults to true for manual local UI trigger)
    const { pid, started_at } = startWorkflow(workflowId, {
      force: body.force !== false,
      dryRun: Boolean(body.dryRun),
      source: body.source,
      limit: typeof body.limit === "number" && body.limit > 0 ? body.limit : undefined,
      query: typeof body.query === "string" && body.query.trim() ? body.query.trim() : undefined,
      rescore: Boolean(body.rescore),
    });

    return NextResponse.json({
      success: true,
      message: `Started workflow "${workflowId}" locally (PID: ${pid}).`,
      workflow_id: workflowId,
      pid,
      started_at,
    });
  } catch (err: any) {
    if (err instanceof WorkflowError) {
      const { running } = err;
      return NextResponse.json(
        {
          success: false,
          error: err.message,
          ...(running && {
            runningWorkflow: { workflow_id: running.workflow_id, pid: running.pid, started_at: running.started_at },
          }),
        },
        { status: err.status }
      );
    }
    console.error("Unhandled error in POST /api/system/trigger-workflow:", err);
    return NextResponse.json(
      {
        success: false,
        error: err?.message || "Internal server error triggering workflow",
      },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/system/trigger-workflow
 * Cancels a currently running local workflow.
 */
export async function DELETE(request: NextRequest) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    pruneDeadProcesses();

    const body = await request.json().catch(() => ({}));
    const workflowId = body.workflow_id as AutomationWorkflowId;

    const stopped = workflowId ? await stopWorkflow(workflowId) : null;
    if (!stopped) {
      return NextResponse.json(
        {
          success: false,
          error: `Workflow "${workflowId}" is not currently running.`,
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Terminated workflow "${workflowId}" (PID: ${stopped.pid}).`,
    });
  } catch (err: any) {
    console.error("Unhandled error in DELETE /api/system/trigger-workflow:", err);
    return NextResponse.json(
      {
        success: false,
        error: err?.message || "Internal server error terminating workflow",
      },
      { status: 500 }
    );
  }
}
