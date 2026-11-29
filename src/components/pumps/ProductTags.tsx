import { Tag } from '@/components/ui';
import { cx } from '@/lib/cx';
import { productCode, productColor, sortProducts } from '@/lib/product-types';

/** A pump's product marks: one tag each, so a dual pump shows GAS and DSL side by side. */
export function ProductTags({
  types,
  size = 'md',
  className,
}: {
  types: readonly string[];
  /** sm: tighter tags and gap, for narrow rows such as the Overview's pump list. */
  size?: 'md' | 'sm';
  className?: string;
}) {
  return (
    <span className={cx('inline-flex items-center', size === 'sm' ? 'gap-1' : 'gap-1.5', className)}>
      {sortProducts(types).map((t) => (
        <Tag key={t} color={productColor(t)} size={size} className="whitespace-nowrap">
          {productCode(t)}
        </Tag>
      ))}
    </span>
  );
}
