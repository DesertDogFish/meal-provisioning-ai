/* D3 · CSS сырого экрана дизайна для React-модалок, собранных вручную. */
import { staticScreens } from '../screens/registry';

export function RawStyle({ screenKey }: { screenKey: keyof typeof staticScreens }) {
  const css = staticScreens[screenKey].css;
  return css ? <style>{css}</style> : null;
}
