"use client"

// Share: two card styles drawn by the server from public data only, and an opt-in "show my words"
// variant drawn here, on this device, from words that never left the page's memory.
import { Copy, Download, Share2 } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { SHARE } from "@/lib/copy"
import { CARD_SIZE, cardModel, defaultStyle, WORDS_RECT, type CardInput, type CardStyle, type Rect } from "@/lib/share-card"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  shareId: string
  card: CardInput
  /** The person's own words, held only in this page's memory. */
  words: string | null
}

export function shareUrl(shareId: string, style: CardStyle, card: Pick<CardInput, "tier">): string {
  const base = `${window.location.origin}/s/${shareId}`
  return style === defaultStyle(card) ? base : `${base}?c=${style}`
}

function imageUrl(shareId: string, style: CardStyle, slot: boolean) {
  return `/og/share/${shareId}?style=${style}${slot ? "&slot=1" : ""}`
}

function lines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const seg = new Intl.Segmenter(undefined, { granularity: "word" })
  const out: string[] = []
  let line = ""
  for (const { segment } of seg.segment(text)) {
    const next = line + segment
    if (ctx.measureText(next).width <= width || !line.trim()) {
      line = next
      // A single run wider than the line (a long word, or text without spaces): break it by character.
      while (ctx.measureText(line).width > width && line.length > 1) {
        let cut = line.length - 1
        while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > width) cut--
        out.push(line.slice(0, cut))
        line = line.slice(cut)
      }
    } else {
      out.push(line.trimEnd())
      line = segment.trimStart()
    }
  }
  if (line.trim()) out.push(line.trimEnd())
  return out
}

async function drawWords(src: string, words: string, rect: Rect): Promise<Blob> {
  const res = await fetch(src)
  if (!res.ok) throw new Error(`card ${res.status}`)
  const bmp = await createImageBitmap(await res.blob())
  const canvas = document.createElement("canvas")
  canvas.width = CARD_SIZE.width
  canvas.height = CARD_SIZE.height
  const ctx = canvas.getContext("2d")!
  ctx.drawImage(bmp, 0, 0)
  const style = getComputedStyle(document.body)
  const family = style.fontFamily
  const ink = style.color
  const quoted = `\u201C${words}\u201D`
  for (let size = 44; size >= 20; size -= 2) {
    await document.fonts.load(`300 ${size}px ${family}`, quoted).catch(() => undefined)
    ctx.font = `300 ${size}px ${family}`
    const ls = lines(ctx, quoted, rect.width)
    const lh = Math.round(size * 1.3)
    if (ls.length * lh <= rect.height || size === 20) {
      ctx.fillStyle = ink
      ctx.textBaseline = "top"
      const top = rect.y + Math.max(0, (rect.height - ls.length * lh) / 2)
      ls.slice(0, Math.floor(rect.height / lh)).forEach((l, i) => ctx.fillText(l, rect.x, top + i * lh + (lh - size) / 2))
      break
    }
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/png"))
}

export function ShareDialog({ open, onOpenChange, shareId, card, words }: Props) {
  const [style, setStyle] = useState<CardStyle>(() => defaultStyle(card))
  const [showWords, setShowWords] = useState(false)
  const [composed, setComposed] = useState<{ key: string; url: string; blob: Blob } | null>(null)
  const [canShareFiles, setCanShareFiles] = useState(false)
  const model = useMemo(() => cardModel(card, style), [card, style])
  const key = `${style}:${showWords}`

  useEffect(() => {
    try {
      const probe = new File([new Blob()], "probe.png", { type: "image/png" })
      // File sharing can only be probed in the browser, after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCanShareFiles(!!navigator.canShare?.({ files: [probe] }))
    } catch {
      setCanShareFiles(false)
    }
  }, [])

  useEffect(() => {
    if (!open || !showWords || !words) return
    let cancelled = false
    let url = ""
    drawWords(imageUrl(shareId, style, true), words, WORDS_RECT[style])
      .then((blob) => {
        if (cancelled) return
        url = URL.createObjectURL(blob)
        setComposed({ key: `${style}:true`, url, blob })
      })
      .catch(() => toast.error(SHARE.showWordsGone))
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [open, showWords, words, shareId, style])

  const ready = showWords ? composed?.key === key : true
  const src = showWords ? (composed?.key === key ? composed.url : null) : imageUrl(shareId, style, false)

  const getBlob = async (): Promise<Blob> => {
    if (showWords && composed?.key === key) return composed.blob
    const res = await fetch(imageUrl(shareId, style, false))
    return res.blob()
  }

  const link = () => shareUrl(shareId, style, card)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{SHARE.title}</DialogTitle>
          <DialogDescription>{SHARE.description}</DialogDescription>
        </DialogHeader>
        <ToggleGroup
          aria-label={SHARE.styleLabel}
          value={[style]}
          onValueChange={(v) => v[0] && setStyle(v[0] as CardStyle)}
        >
          <ToggleGroupItem value="common">{SHARE.common}</ToggleGroupItem>
          <ToggleGroupItem value="rare">{SHARE.rare}</ToggleGroupItem>
        </ToggleGroup>
        <div className="relative aspect-[1200/630] overflow-hidden rounded-inner bg-(--night-950) outline-1 -outline-offset-1 outline-(--glass-edge)">
          {src && (
            // eslint-disable-next-line @next/next/no-img-element -- a generated PNG or a local blob; next/image adds nothing here
            <img key={src} src={src} alt={model.alt} width={1200} height={630} className="size-full object-cover" />
          )}
        </div>
        <div className="flex items-start gap-3">
          <Switch
            id="show-words"
            checked={showWords}
            disabled={!words}
            onCheckedChange={setShowWords}
            aria-describedby="show-words-note"
            className="mt-0.5"
          />
          <div className="flex flex-col gap-1">
            <label htmlFor="show-words" className="text-[15px]">
              {SHARE.showWords}
            </label>
            <p id="show-words-note" className="text-sm text-muted-foreground">
              {words ? SHARE.showWordsNote : SHARE.showWordsGone}
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link())
                toast(SHARE.copied)
              } catch {
                toast(link())
              }
            }}
          >
            <Copy strokeWidth={1.5} />
            {SHARE.copyLink}
          </Button>
          <Button
            variant="outline"
            disabled={!ready}
            onClick={async () => {
              const blob = await getBlob()
              const a = document.createElement("a")
              a.href = URL.createObjectURL(blob)
              a.download = `same-light-${style}.png`
              a.click()
              setTimeout(() => URL.revokeObjectURL(a.href), 1000)
            }}
          >
            <Download strokeWidth={1.5} />
            {SHARE.download}
          </Button>
          {canShareFiles && (
            <Button
              disabled={!ready}
              onClick={async () => {
                const blob = await getBlob()
                const file = new File([blob], `same-light-${style}.png`, { type: "image/png" })
                try {
                  await navigator.share({ files: [file], url: link() })
                } catch {
                  // Dismissed by the person, or the target refused: nothing to undo.
                }
              }}
            >
              <Share2 strokeWidth={1.5} />
              {SHARE.nativeShare}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
