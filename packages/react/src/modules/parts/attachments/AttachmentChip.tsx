// A file of a question as a chip: a thumbnail for an image, an icon with the name and the size for a
// document, a ring while the page reads it, and a note when the account that answers does not read it. In
// the question box the chip has a remove button; in the conversation an image's chip opens the lightbox.

import type { AttachmentKind } from '@tensorpass/aiconnect/attachments';
import { useModuleCopy } from '../../../ModuleCopyContext.ts';
import { useFocusHandoff } from '../../useFocusHandoff.ts';
import { CloseIcon, FileIcon } from '../icons.tsx';
import { fileSize } from './fileSize.ts';

export interface AttachmentChipProps {
  name: string;
  size: number;
  kind: AttachmentKind;
  // The image as the model receives it, for the thumbnail; absent while the page reads it.
  preview?: string;
  reading?: boolean;
  // Why the account that answers will not read the file.
  note?: string;
  onRemove?: () => void;
  onOpen?: () => void;
}

function ChipFace({ name, size, kind, preview }: Pick<AttachmentChipProps, 'name' | 'size' | 'kind' | 'preview'>) {
  const { locale } = useModuleCopy();
  if (kind === 'image') {
    return preview ? <img className="aic-chip-thumb" src={preview} alt="" /> : <span className="aic-chip-thumb" />;
  }
  const sizeLabel = fileSize(size, locale);
  // A size such as "248 kB" mixes a number and a Latin unit. Without an isolate, a Hebrew
  // page draws it as "kB 248". <bdi> keeps the size's own direction and leaves an Arabic
  // unit right to left, which dir="ltr" would reverse. A Hebrew size that rounds to 1 is
  // written "kB", U+200F, "1": the isolate then sees a Latin letter first and draws "kB1",
  // so that string sets dir="rtl" and the unit stays after the number.
  const sizeDir = sizeLabel.includes('\u200f') ? 'rtl' : undefined;
  return (
    <>
      <span className="aic-chip-icon"><FileIcon /></span>
      <span className="aic-chip-text">
        <span className="aic-chip-name" dir="auto">{name}</span>
        <span className="aic-chip-size"><bdi dir={sizeDir}>{sizeLabel}</bdi></span>
      </span>
    </>
  );
}

export function AttachmentChip({ reading, note, onRemove, onOpen, ...face }: AttachmentChipProps) {
  const { moduleMessages } = useModuleCopy();
  // Remove takes the chip away, and the field gets the focus.
  const handoff = useFocusHandoff<HTMLButtonElement>();
  const label = face.kind === 'image' ? `${moduleMessages.openImage}: ${face.name}` : face.name;
  return (
    <li className="aic-chip" data-kind={face.kind} data-reading={reading || undefined}
      data-unread={note ? true : undefined} title={note ?? face.name}>
      {onOpen ? (
        <button type="button" className="aic-chip-open" aria-label={label} onClick={onOpen}>
          <ChipFace {...face} />
        </button>
      ) : <ChipFace {...face} />}
      {reading ? <span className="aic-chip-ring" role="status" aria-label={moduleMessages.attachmentReading} /> : null}
      {note ? <span className="aic-visually-hidden">{note}</span> : null}
      {onRemove ? (
        <button ref={handoff} type="button" className="aic-chip-remove" onClick={onRemove}
          aria-label={moduleMessages.attachmentRemove.replaceAll('{name}', face.name)}>
          <CloseIcon />
        </button>
      ) : null}
    </li>
  );
}
