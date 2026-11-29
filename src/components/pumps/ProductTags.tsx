import { Tag } from '@/components/ui';
import { cx } from '@/lib/cx';
import { productCode, productColor, sortProducts } from '@/lib/product-types';

/** A pump's product marks: one tag each, so a dual pump shows GAS and DSL side by side. */
export function ProductTags({ types, className }: { types: readonly string[]; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5', className)}>
      {sortProducts(types).map((t) => (
        <Tag key={t} color={productColor(t)} className="whitespace-nowrap">
          {productCode(t)}
        </Tag>
      ))}
    </span>
  );
}
