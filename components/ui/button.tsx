import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// De-generic pass (build skill, shadcn.md §4): named transition properties that include `scale`
// (Tailwind 4's scale-* sets the `scale` property), a 0.96 press only under motion-safe and never
// when disabled, a focus outline that appears instantly, 44px targets, solid hover steps.
const variants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center gap-2 rounded-inner border text-[15px] leading-none font-normal whitespace-nowrap transition-[background-color,color,border-color,scale] duration-150 ease-out outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid disabled:cursor-not-allowed motion-safe:not-disabled:not-data-disabled:active:scale-[0.96] data-disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[18px]",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground hover:bg-primary-strong disabled:bg-(--night-700) disabled:text-(--night-300) data-disabled:bg-(--night-700) data-disabled:text-(--night-300)",
        outline:
          "border-input bg-transparent text-foreground hover:bg-hover disabled:text-(--night-400) aria-expanded:bg-hover",
        ghost:
          "border-transparent bg-transparent text-foreground hover:bg-hover disabled:text-(--night-400) aria-expanded:bg-hover",
        link: "h-auto border-transparent px-0 text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 px-4",
        sm: "h-9 px-3 text-sm after:absolute after:inset-x-0 after:-inset-y-1",
        icon: "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

/**
 * Always merged, so a className on a raw link (`<a className={buttonVariants(…)}>`) overrides the
 * base instead of colliding with it. Unmerged, outline links kept both border colours and the
 * transparent one won: Call 988 and Text 988 rendered with no outline.
 */
function buttonVariants(props?: Parameters<typeof variants>[0]) {
  return cn(variants(props))
}

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof variants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  )
}

export { Button, buttonVariants }
