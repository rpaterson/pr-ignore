/**
 * Styles of the elements PR Ignore adds. Colors come from GitHub's own theme variables, so
 * the elements follow the light and dark themes.
 */
export const STYLES = `
.pr-ignore-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
  padding: 8px 16px;
  border: 1px solid var(--borderColor-default, var(--color-border-default, #d1d9e0));
  border-radius: 6px;
  background: var(--bgColor-muted, var(--color-canvas-subtle, #f6f8fa));
  color: var(--fgColor-muted, var(--color-fg-muted, #59636e));
  font-size: 14px;
  line-height: 20px;
}
.pr-ignore-notice[data-kind="error"] {
  border-color: var(--borderColor-attention-muted, var(--color-attention-muted, #d4a72c66));
  background: var(--bgColor-attention-muted, var(--color-attention-subtle, #fff8c5));
  color: var(--fgColor-default, var(--color-fg-default, #1f2328));
}
.pr-ignore-notice svg {
  flex: none;
  fill: currentColor;
}
.pr-ignore-notice button {
  padding: 0;
  border: 0;
  background: none;
  color: var(--fgColor-accent, var(--color-accent-fg, #0969da));
  font: inherit;
  cursor: pointer;
}
.pr-ignore-notice button:hover {
  text-decoration: underline;
}
.pr-ignore-label {
  display: inline-block;
  flex: none;
  margin-left: 8px;
  padding: 0 7px;
  border: 1px solid var(--borderColor-default, var(--color-border-default, #d1d9e0));
  border-radius: 2em;
  color: var(--fgColor-muted, var(--color-fg-muted, #59636e));
  font-family: var(--fontStack-sansSerif, -apple-system, "Segoe UI", sans-serif);
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  white-space: nowrap;
  vertical-align: middle;
  cursor: default;
}
/* The submenu of "Ignored files" on the new page: the box of GitHub's own menus. */
.pr-ignore-submenu {
  position: fixed;
  z-index: 1;
  width: max-content;
  min-width: 192px;
  max-width: calc(100vw - 2rem);
  max-height: calc(100vh - 1rem);
  overflow: auto;
  border-radius: var(--borderRadius-large, 0.75rem);
  background-color: var(--overlay-bgColor, var(--color-canvas-overlay, #fff));
  box-shadow: var(
    --shadow-floating-small,
    0 0 0 1px #d1d9e080,
    0 6px 12px -3px #25292e0a,
    0 6px 18px 0 #25292e1f
  );
  animation: pr-ignore-appear 200ms cubic-bezier(0.33, 1, 0.68, 1);
}
@keyframes pr-ignore-appear {
  from {
    opacity: 0;
  }
}
.pr-ignore-settings {
  margin-top: 8px;
  padding: 8px 4px 0;
  border-top: 1px solid var(--borderColor-muted, var(--color-border-muted, #d1d9e0b3));
}
.pr-ignore-settings h5 {
  margin-bottom: 8px;
}
.pr-ignore-settings label {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 4px;
  font-weight: 400;
  white-space: nowrap;
  cursor: pointer;
}
`;
