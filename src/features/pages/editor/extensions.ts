import { getSchema, type Extensions } from '@tiptap/react'
import Collaboration from '@tiptap/extension-collaboration'
import { isChangeOrigin } from '@tiptap/extension-collaboration'
import Placeholder from '@tiptap/extension-placeholder'
import UniqueID from '@tiptap/extension-unique-id'
import StarterKit from '@tiptap/starter-kit'
import type * as Y from 'yjs'

const BLOCK_TYPES = ['paragraph', 'heading', 'bulletList', 'orderedList', 'listItem']

export function createBasePageExtensions(): Extensions {
  return [
    StarterKit.configure({
      undoRedo: false,
      heading: {
        levels: [1, 2, 3],
        HTMLAttributes: { dir: 'auto' },
      },
      paragraph: {
        HTMLAttributes: { dir: 'auto' },
      },
      bulletList: {
        keepMarks: true,
        keepAttributes: false,
        HTMLAttributes: { dir: 'auto' },
      },
      orderedList: {
        keepMarks: true,
        keepAttributes: false,
        HTMLAttributes: { dir: 'auto' },
      },
      listItem: {
        HTMLAttributes: { dir: 'auto' },
      },
      blockquote: false,
      codeBlock: false,
      code: false,
      horizontalRule: false,
      link: {
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          rel: 'noopener noreferrer nofollow',
          target: '_blank',
        },
      },
    }),
    UniqueID.configure({
      attributeName: 'uid',
      types: BLOCK_TYPES,
      generateID: () => crypto.randomUUID(),
      filterTransaction: (tr) => !isChangeOrigin(tr),
    }),
  ]
}

export function getPageSchema() {
  return getSchema(createBasePageExtensions())
}

export function createPageEditorExtensions(options: {
  fragment?: Y.XmlFragment | null
  placeholder?: string
}): Extensions {
  const extensions = createBasePageExtensions()
  if (options.fragment) {
    extensions.push(
      Collaboration.configure({
        fragment: options.fragment,
      }),
    )
  }
  if (options.placeholder) {
    extensions.push(
      Placeholder.configure({
        placeholder: options.placeholder,
      }),
    )
  }
  return extensions
}
