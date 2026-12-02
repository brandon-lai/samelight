import { Experience } from "@/components/experience/experience"
import { currentState } from "@/lib/server/snapshot"

export default function Page() {
  return <Experience initialState={currentState()} />
}
