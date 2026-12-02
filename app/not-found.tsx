import Link from "next/link"

import { buttonVariants } from "@/components/ui/button"
import { NOT_FOUND } from "@/lib/copy"

export const metadata = { title: NOT_FOUND.title }

/** An empty patch of sky: just the limb of a sphere with nothing in it, and the way back. */
export default function NotFound() {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden px-6">
      <div
        aria-hidden
        className="empty-sphere absolute size-[min(80vmin,34rem)] rounded-full"
      />
      <div className="relative flex max-w-[min(40ch,70vmin)] flex-col items-center gap-4 text-center">
        <h1 className="text-[40px] leading-tight font-extralight">
          {NOT_FOUND.title}
        </h1>
        <p className="text-pretty text-muted-foreground">{NOT_FOUND.body}</p>
        <Link href="/" className={buttonVariants({ className: "mt-2" })}>
          {NOT_FOUND.home}
        </Link>
      </div>
    </main>
  )
}
