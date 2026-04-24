import type { ServerWebSocket } from 'bun';
import type { WsEvent, AgentState } from '../types';

export type WsClient = ServerWebSocket<{ id: string }>;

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
    this.broadcast({ type: 'activity:log', agentId, action, detail, timestamp });
  }

  get clientCount(): number {
    return this.clients.size;
  }

  private broadcast(event: WsEvent): void {
    const data = JSON.stringify(event);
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
