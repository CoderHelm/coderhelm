import { WhereChip } from "@/components/local/parts";
import { placeWords, type RunPlace } from "@/lib/run-place";

/**
 * Where a run runs, on its row in any list: a laptop with "Your Mac" or
 * "Dana's Mac", or a cloud with "Cloud". Nothing while it isn't decided. The
 * hover, and a screen reader, get the whole sentence.
 */
export function RunPlaceChip({ place }: { place?: RunPlace | null }) {
  const w = placeWords(place);
  return w ? <WhereChip place={w.place} label={w.label} title={w.title} testId="run-place" /> : null;
}
