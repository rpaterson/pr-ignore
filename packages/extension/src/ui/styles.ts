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
