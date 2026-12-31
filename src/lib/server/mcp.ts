import type { LedgerCommand } from '$lib/domain/commands';
import type { Zone } from '$lib/domain/day';
import type { LedgerEvent } from '$lib/domain/events';
import { READ_TOOLS } from './mcp-read';
import { Refusal, type ReadTool, type WriteTool } from './mcp-tool';
import { WRITE_TOOLS } from './mcp-write';

// The MCP server Duet talks to: JSON-RPC over one POST (the Streamable HTTP transport, answering in plain JSON, no stream, no session).
// The tools are in mcp-read.ts and mcp-write.ts. `now`, the zone, the events and the way to write come in; nothing here does I/O.

/** Protocol versions this server speaks, newest first; a client asking for another gets the newest. */
const VERSIONS = ['2025-06-18', '2025-03-26'];

/** A JSON-RPC message as it arrives. */
export type RpcRequest = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
/** A JSON-RPC answer. */
export type RpcResponse = { jsonrpc: '2.0'; id: string | number | null } & ({ result: unknown } | { error: { code: number; message: string } });
/** What a call needs from the request: the stream, read only when a tool asks; commands through the decider, whose "no" comes back as a sentence; whether this connection was allowed to write; the clock; and the zone its days are in. */
export type RpcContext = { events: () => Promise<LedgerEvent[]>; execute: (commands: LedgerCommand[]) => Promise<string | null>; write: boolean; now: number; tz: Zone };

const READ_ONLY = 'This connection can only read. To log or change anything, the person disconnects Ledger here, connects it again, and picks “Read and change” on the page that opens.';
const WRITING =
	'Write only what the person said they did or asked for: never guess a weight, a count or a time — ask. A set cannot be deleted, only corrected, so read back what was logged. Confirm before removing a workout or changing settings they did not spell out.';

/** A tool as the model is told of it, with what it may touch. */
const described = ({ run: _, ...t }: ReadTool | WriteTool) => {
	const { destructive, ...spec } = t as Omit<WriteTool, 'run'>;
	return { ...spec, annotations: READ_TOOLS.some((r) => r.name === t.name) ? { readOnlyHint: true } : { readOnlyHint: false, destructiveHint: destructive === true, openWorldHint: false } };
};

const ok = (id: RpcRequest['id'], result: unknown): RpcResponse => ({ jsonrpc: '2.0', id: id ?? null, result });
const fail = (id: RpcRequest['id'], code: number, message: string): RpcResponse => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/** One JSON-RPC message in, its answer out — null for a notification, which gets none. */
export async function handleRpc(msg: RpcRequest, ctx: RpcContext): Promise<RpcResponse | null> {
	if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(null, -32600, 'Invalid request');
	if (msg.id === undefined) return null;
	const params = msg.params ?? {};
	switch (msg.method) {
		case 'initialize': {
			const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
			return ok(msg.id, {
				protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
				capabilities: { tools: {} },
				serverInfo: { name: 'ledger', version: '0.1.0' },
				instructions: `One person’s training ledger: their sessions, sets, plan and settings. Loads are in pounds and distances in miles; "lb each hand" is per dumbbell. A "date" is the day in ${ctx.tz}; an "at" is UTC. ${ctx.write ? WRITING : READ_ONLY}`
			});
		}
		case 'ping':
			return ok(msg.id, {});
		case 'tools/list':
			return ok(msg.id, { tools: (ctx.write ? [...READ_TOOLS, ...WRITE_TOOLS] : READ_TOOLS).map(described) });
		case 'tools/call': {
			const reads = READ_TOOLS.find((t) => t.name === params.name);
			const writes = WRITE_TOOLS.find((t) => t.name === params.name);
			if (!reads && !writes) return fail(msg.id, -32602, `Unknown tool: ${String(params.name)}`);
			const args = (params.arguments ?? {}) as Record<string, unknown>;
			let result: unknown;
			try {
				if (writes && !ctx.write) throw new Refusal(READ_ONLY);
				const read = { events: await ctx.events(), now: ctx.now, tz: ctx.tz };
				const execute = async (commands: LedgerCommand[]) => {
					const no = await ctx.execute(commands);
					if (no) throw new Refusal(no);
					return ctx.events();
				};
				result = writes ? await writes.run(args, { ...read, execute }) : reads!.run(args, read);
			} catch (e) {
				if (e instanceof Refusal) return ok(msg.id, { content: [{ type: 'text', text: e.message }], isError: true });
				throw e;
			}
			return ok(msg.id, { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: Array.isArray(result) ? { items: result } : result });
		}
		default:
			return fail(msg.id, -32601, `Method not found: ${msg.method}`);
	}
}
