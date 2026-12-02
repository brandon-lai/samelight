import { ImageResponse } from "next/og"

import { Mark } from "@/lib/server/mark"

export const size = { width: 32, height: 32 }
export const contentType = "image/png"

export default function Icon() {
  return new ImageResponse(<Mark px={32} />, size)
}
