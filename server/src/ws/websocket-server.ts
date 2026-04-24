import type { ServerWebSocket } from 'bun';
import type { WsEvent, AgentState } from '../types';

export type WsClient = ServerWebSocket<{ id: string }>;

/** Upper bound on activity-feed `detail` strings — multi-line HEREDOC bash
 * commands and deep nested file paths would otherwise stream unbounded
 * payloads over the socket and bloat the client's 200-entry ring buffer. */
const MAX_ACTIVITY_DETAIL_LENGTH = 256;

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

export class WebSocketServer {
  private clients = new Set<WsClient>();

  handleOpen(ws: WsClient): void {
    this.clients.add(ws);
    console.log(`[WS] client connected (total: ${this.clients.size})`);
  }

  handleClose(ws: WsClient): void {
    this.clients.delete(ws);
    console.log(`[WS] client disconnected (total: ${this.clients.size})`);
  }

  sendSnapshot(ws: WsClient, agents: AgentState[], configDirs: readonly string[]): void {
    const event: WsEvent = { type: 'snapshot', agents, configDirs: [...configDirs] };
    try {
      ws.send(JSON.stringify(event));
    } catch (err) {
      console.error('[WS] failed to send snapshot, evicting client:', err);
      this.clients.delete(ws);
    }
  }

  broadcastAgentUpdate(agent: AgentState): void {
    this.broadcast({ type: 'agent:update', agent });
  }

  broadcastNewAgent(agent: AgentState): void {
    this.broadcast({ type: 'agent:new', agent });
  }

  broadcastAgentComplete(id: string): void {
    this.broadcast({ type: 'agent:complete', id });
  }

  broadcastActivityLog(agentId: string, action: string, detail: string, timestamp: number): void {
    this.broadcast({
      type: 'activity:log',
      agentId,
      action,
      detail: truncate(detail, MAX_ACTIVITY_DETAIL_LENGTH),
      timestamp,
    });
  }

  get clientCount(): number {
    return this.clients.size;
  }

  private broadcast(event: WsEvent): void {
    let data: string;
    try {
      data = JSON.stringify(event);
    } catch (err) {
      // Circular references, BigInt, or a throwing toJSON() getter would land
      // here — dropping the whole broadcast is better than spraying a corrupt
      // partial frame to half the clients.
      console.error(`[WS] failed to serialize ${event.type} event, dropping:`, err);
      return;
    }
    const dead: WsClient[] = [];
    for (const client of this.clients) {
      try {
        client.send(data);
      } catch (err) {
        console.error('[WS] send failed, evicting client:', err);
        dead.push(client);
      }
    }
    for (const client of dead) {
      this.clients.delete(client);
    }
  }
}
