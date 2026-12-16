// Icônes du jeu (assets de l'API, SVG blancs) teintées par la couleur du texte grâce
// à un masque CSS. Toujours décoratives : le sens est porté par un texte visible ou
// par un libellé pour lecteurs d'écran.
const BASE = 'https://assets-bucket.deadlock-api.com/assets-api-res/icons';
const ICONS = {
  souls: `${BASE}/hud/icons/icon_soul.svg`,
  duration: `${BASE}/icons/properties/duration.svg`,
  kill: `${BASE}/post_game/attributes/icon_kill.svg`,
  death: `${BASE}/replay/icon_death.svg`,
  ranked: `${BASE}/post_game/nav_icon_ranked.svg`,
} as const;

export type GameIconName = keyof typeof ICONS;

export function GameIcon({
  name,
  className = 'size-3',
}: {
  name: GameIconName;
  className?: string;
}) {
  const url = `url("${ICONS[name]}")`;
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 bg-current ${className}`}
      style={{
        maskImage: url,
        WebkitMaskImage: url,
        maskSize: 'contain',
        WebkitMaskSize: 'contain',
        maskRepeat: 'no-repeat',
        WebkitMaskRepeat: 'no-repeat',
        maskPosition: 'center',
        WebkitMaskPosition: 'center',
      }}
    />
  );
}
