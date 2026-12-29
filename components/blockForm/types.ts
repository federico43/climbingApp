import type { Block } from "@/components/workoutBlocks"
import type { BlockRow } from "@/services/BoulderGraphService"
import type { FormMode } from "@/utils/blockForm"

// What the block picker asks the form for (BlockPickerModal's onOpenForm):
// which block, and what happens with it.
export interface BlockFormRequest {
  mode: FormMode
  /** What the form opens with. */
  block: Block
  /** Offers "Save to library" (on by default). */
  canSave: boolean
  /** The library as it is now, for "You already have…". */
  library: () => BlockRow[]
  /** Rejects when it couldn't be saved: the form stays open with everything in it. */
  onSave: (block: Block, saveToLibrary: boolean) => Promise<void>
  /** Uses the library's block with the same name instead. */
  onUse?: (row: BlockRow) => void
  /** A library block: asks, then takes it out of the library. */
  onDelete?: () => void
}
