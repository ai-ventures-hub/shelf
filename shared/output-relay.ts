/**
 * Sits between a launched tool and the MCP server that launched it, as its own
 * detached process. An agent session's MCP server is short-lived; when it held
 * the tool's output pipes itself, its exit broke them and the tool died at its
 * next log line.
 *
 * While the server is up, output passes straight through and the server masks
 * and stores it. Once the server is gone, this process does the same work, so
 * unmasked output never reaches the disk.
 *
 * argv: <data root> <tool id> <run id> <host pid>
 * fds:  3/4 the tool's stdout/stderr · 1/2 the host's
 */
import net from 'node:net'
import { StringDecoder } from 'node:string_decoder'
import { LibraryStore } from './library-store'
import { ProcessRuntimeSupport } from './process-runtime-support'
import { ReceiptStore } from './receipt-store'
import { RunLogStore } from './run-log-store'
import { toolSecretValues } from './types'

/** Longer than a line the log store keeps; enough for it to see one is oversized. */
const MAX_HELD_CHARS = 8_200
/** Whoever stopped the tool records the stop first; only then close a leftover receipt. */
const RECEIPT_GRACE_MS = 5_000

async function main(): Promise<void> {
  const [root, toolId, runId, host] = process.argv.slice(2)
  const hostGone = () => process.ppid !== Number(host)
  const library = new LibraryStore(root)
  const runtime = new ProcessRuntimeSupport(undefined, undefined, (id) => toolSecretValues(library.get(id)), new RunLogStore(root))
  runtime.attachRun(toolId, runId)

  const relay = async (fd: number, stream: 'stdout' | 'stderr') => {
    const out = process[stream]
    // The write callback reports a closed host; without a listener it would throw.
    out.on('error', () => {})
    const forward = (chunk: Buffer) =>
      new Promise<boolean>((resolve) => { out.write(chunk, (err) => resolve(!err)) })
    const input = new net.Socket({ fd, readable: true, writable: false })
    const decoder = new StringDecoder('utf8')
    // The unfinished line the host is holding. It is lost with the host, and
    // storing only the rest of the line could expose half of a masked value.
    let held = ''
    let forwarding = true
    try {
      for await (const chunk of input as AsyncIterable<Buffer>) {
        const text = decoder.write(chunk)
        if (forwarding && !hostGone() && await forward(chunk)) {
          const line = held + text
          held = line.slice(Math.max(line.lastIndexOf('\n'), line.lastIndexOf('\r')) + 1).slice(0, MAX_HELD_CHARS)
          continue
        }
        forwarding = false
        runtime.appendLog(toolId, stream, held + text)
        held = ''
      }
    } catch { /* the tool's end closed abruptly: same as its end of output */ }
    if (hostGone()) runtime.appendLog(toolId, stream, held + decoder.end())
  }

  await Promise.all([relay(3, 'stdout'), relay(4, 'stderr')])
  if (!hostGone()) return
  runtime.flushLogs(toolId)
  // Nobody is left to see the tool exit. Opening the store closes receipts
  // whose process is gone, and leaves one that is still running alone.
  await new Promise((resolve) => setTimeout(resolve, RECEIPT_GRACE_MS))
  new ReceiptStore(root)
}

main().then(() => process.exit(0), () => process.exit(1))
