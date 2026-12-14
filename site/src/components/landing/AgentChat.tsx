import Image from 'next/image'
import Link from 'next/link'
import { guidePath } from '@/lib/guides'
import { ShelfMark } from '@/components/ShelfMark'
import { MCP_CLIENTS } from '@/lib/landing-demos'
import { LandingVideo } from './LandingVideo'

/** Each client sits at the center of one equal-width column. */
function AgentConnections() {
  return (
    <div className="agent-connections">
      <div className="agent-hub" aria-hidden="true">
        <ShelfMark className="agent-mark" />
      </div>
      <svg className="agent-paths" viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true">
        {MCP_CLIENTS.map((client, index) => {
          const x = (index + 0.5) * 100 / MCP_CLIENTS.length
          return (
            <path
              key={client.id}
              d={`M50 0 C50 30 ${x} 14 ${x} 50`}
              vectorEffect="non-scaling-stroke"
            />
          )
        })}
      </svg>
      <ul className="agent-clients" aria-label="Compatible AI apps">
        {MCP_CLIENTS.map((client) => (
          <li key={client.id}>
            <Link prefetch={false} href={guidePath(client.id)} aria-label={`${client.name} setup guide`}>
              <span className="logo-tile">
                <Image src={client.logo} alt="" width={30} height={30} />
              </span>
              {client.chip}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function AgentChat() {
  return (
    <section id="agents" className="section" aria-labelledby="agents-heading">
      <div className="section-inner chat-grid">
        <div className="chat-copy">
          <p className="eyebrow">AI integrations</p>
          <h2 id="agents-heading" className="sec-h2">
            “Open Image Polisher.”
          </h2>
          <p className="sec-lead">
            Connect your AI apps to the same Shelf library over MCP. Ask for a tool by name
            and your agent can start it and give you the local URL.
          </p>
          <AgentConnections />
        </div>
        <div className="agent-demo" data-reveal>
          <LandingVideo
            behavior="click"
            caption="Cursor asks Shelf to launch Image Polisher. Shelf starts it and returns the live URL."
            label="Shelf demo: Cursor asking Shelf to launch Image Polisher"
            playLabel="Watch an agent launch a tool"
            poster="/media/shelf-agent-launch-poster.webp"
            src="/media/shelf-agent-launch.mp4"
            variant="agent"
          />
        </div>
      </div>
    </section>
  )
}
