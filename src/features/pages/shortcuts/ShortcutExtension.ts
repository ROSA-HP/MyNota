import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import {
  SHORTCUT_REGISTRY,
  getEffectiveBinding,
  isMacPlatform,
  loadShortcutOverrides,
  matchesBindingEvent,
  pushRecentCommandId,
  type ShortcutContext,
  type ShortcutOverrides,
} from './registry'

export interface ShortcutRegistryExtensionOptions {
  /** Getter returning current overrides (read dynamically on every keystroke). */
  getOverrides?: () => ShortcutOverrides
  /** Context callbacks for dialogs/bars/math insertion. */
  getContext?: () => ShortcutContext
}

const PLUGIN_KEY = new PluginKey('mynotaShortcutRegistry')

export let shortcutOverridesGetter: () => ShortcutOverrides = () => loadShortcutOverrides()

export function setShortcutOverridesGetter(fn: () => ShortcutOverrides): void {
  shortcutOverridesGetter = fn
}

/**
 * Single Tiptap extension that executes every shortcut in `SHORTCUT_REGISTRY`
 * using physical `event.code` matching so US, Arabic, German, and macOS Option layouts
 * all work identically and user rebindings take effect immediately without reload.
 */
export const ShortcutRegistryExtension = Extension.create<ShortcutRegistryExtensionOptions>({
  name: 'mynotaShortcutRegistry',
  priority: 1000,

  addOptions() {
    return {
      getOverrides: () => shortcutOverridesGetter(),
      getContext: () => ({}),
    }
  },

  addProseMirrorPlugins() {
    const mac = isMacPlatform()

    return [
      new Plugin({
        key: PLUGIN_KEY,
        props: {
          handleKeyDown: (_view, event) => {
            if (event.isComposing || event.key === 'Process') return false
            // Never intercept plain typing with no modifiers (except Enter/Escape etc. if bound)
            if (!event.ctrlKey && !event.metaKey && !event.altKey) return false

            const overrides = this.options.getOverrides?.() ?? shortcutOverridesGetter()
            const ctx = this.options.getContext?.() ?? {}
            const editor = this.editor
            if (!editor || editor.isDestroyed) return false

            // Check longer/more-specific modifier combinations first (e.g. Mod+Alt+Shift+H before Mod+H)
            const candidates = SHORTCUT_REGISTRY.map((def) => ({
              def,
              binding: getEffectiveBinding(def.id, overrides, mac),
            }))
              .filter((item) => Boolean(item.binding))
              .sort((a, b) => b.binding.split('+').length - a.binding.split('+').length)

            for (const { def, binding } of candidates) {
              if (!matchesBindingEvent(event, binding, mac)) continue
              if (def.when && !def.when(editor)) continue
              // Skip read-only editing commands when editor is not editable
              if (!editor.isEditable && def.group !== 'navigation') continue
              const handled = def.run(editor, ctx)
              if (handled !== false) {
                event.preventDefault()
                event.stopPropagation()
                if (def.inCommandBar !== false) {
                  pushRecentCommandId(def.id)
                }
                return true
              }
            }
            return false
          },
        },
      }),
    ]
  },
})
