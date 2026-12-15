import type { ClientMessage, ServerMessage } from '../net/protocol'

export function gameSocketUrl(): string {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${location.host}/ws`
}

export class NetClient {
  private ws: WebSocket | null = null
  private closedByUs = false

  constructor(
    private readonly onMessage: (message: ServerMessage) => void,
    private readonly onClose: () => void,
  ) {}

  get isOpen(): boolean {
    return this.ws?.readyState === WebSocket.OPEN
  }

  connect(url: string): Promise<void> {
    this.closedByUs = false
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url)
      let settled = false
      const timer = window.setTimeout(() => {
        if (settled) return
        settled = true
        ws.close()
        reject(new Error('timeout'))
      }, 4000)
      ws.addEventListener('open', () => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        this.ws = ws
        resolve()
      })
      ws.addEventListener('error', () => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        reject(new Error('connect'))
      })
      ws.addEventListener('message', (event) => {
        if (typeof event.data !== 'string') return
        let parsed: unknown
        try {
          parsed = JSON.parse(event.data)
        } catch {
          return
        }
        if (!parsed || typeof parsed !== 'object' || !('type' in parsed)) return
        this.onMessage(parsed as ServerMessage)
      })
      ws.addEventListener('close', () => {
        this.ws = null
        if (!this.closedByUs) this.onClose()
      })
    })
  }

  send(message: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message))
  }

  close(): void {
    this.closedByUs = true
    this.ws?.close()
    this.ws = null
  }
}
