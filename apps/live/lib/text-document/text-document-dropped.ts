// What a person is told of a change of theirs that the room refused (docs/specs/034-text-documents/
// live-editing-and-storage.md "Refused edits").
import type { DroppedChanges } from '@/lib/live-tab/live-tab-settling';
import { TEXT_DOCUMENT_LIMIT_NOTICES } from './text-document-limit';

const WORDS_LEFT_OUT =
  'Something you wrote couldn’t be saved, so it’s no longer in the document. Copy it if you want to keep it.';
const CHANGE_PUT_BACK = 'Something you changed couldn’t be saved, so it’s back as it was.';

export function droppedChangeNotice({ refusal, words }: DroppedChanges): string {
  const said = words.length > 0 ? WORDS_LEFT_OUT : CHANGE_PUT_BACK;
  return refusal === 'characters' || refusal === 'state'
    ? `${TEXT_DOCUMENT_LIMIT_NOTICES[refusal]} ${said}`
    : said;
}
