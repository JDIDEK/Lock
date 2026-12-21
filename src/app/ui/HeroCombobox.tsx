// Choix d'un héros : la liste avec recherche, et son portrait.
import type { ComponentProps } from 'react';
import type { Hero } from '../../meta/heroes';
import { Combobox } from './Combobox';
import { HeroPortrait } from './HeroPortrait';

export interface HeroOption {
  id: number;
  name: string;
  hero: Hero | undefined;
  count?: number;
}

export function HeroCombobox({
  options,
  ...props
}: Omit<ComponentProps<typeof Combobox>, 'options'> & { options: readonly HeroOption[] }) {
  return (
    <Combobox
      {...props}
      options={options.map(({ hero, ...o }) => ({
        ...o,
        icon: <HeroPortrait hero={hero} size="sm" />,
      }))}
    />
  );
}
