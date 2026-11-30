'use client';

import { useId, type ReactNode } from 'react';
import { Drawer, type DrawerProps } from 'antd';

/**
 * The drawer's head (Figma "Side panel"): the H2 title with a line under it
 * saying what the panel does, both above the divider. Pass it as an antd
 * Drawer's `title` where SidePanel cannot be used.
 */
export function DrawerTitle({
  title,
  description,
  titleId,
  descriptionId,
}: {
  title: ReactNode;
  description?: ReactNode;
  titleId?: string;
  descriptionId?: string;
}) {
  return (
    <span className="flex flex-col gap-1">
      <span id={titleId}>{title}</span>
      {description ? (
        <span id={descriptionId} className="block text-14 leading-5 font-normal tracking-normal text-text-secondary">
          {description}
        </span>
      ) : null}
    </span>
  );
}

export interface SidePanelProps extends Omit<DrawerProps, 'title' | 'size'> {
  title: ReactNode;
  /** One or two sentences under the title, in the head: what the panel does. */
  description?: ReactNode;
  /** Width in px. The design's side panel is 460. */
  size?: number;
}

/**
 * A side panel for a form or a record: antd's Drawer at the design's 460px,
 * with the description in the head. The panel is named by its title alone and
 * described by the description.
 */
export function SidePanel({ title, description, size = 460, ...rest }: SidePanelProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  return (
    <Drawer
      size={size}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      title={<DrawerTitle title={title} description={description} titleId={titleId} descriptionId={descriptionId} />}
      {...rest}
    />
  );
}
