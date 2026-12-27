import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { articles, originalPost, readingPaths } from '@/lib/articles';
import { getWorksheet } from '@/lib/industry-worksheets';

describe('fieldbook publishing checks', () => {
  it('retains unique search destinations, images and navigable paths', () => {
    const slugs = new Set(articles.map(post => post.slug));
    expect(slugs.size).toBe(articles.length);
    expect(slugs.has(originalPost.slug)).toBe(false);
    expect(new Set(articles.map(post => post.seoTitle)).size).toBe(articles.length);
    expect(new Set(articles.map(post => post.description)).size).toBe(articles.length);
    for (const post of articles) {
      expect(existsSync(join(process.cwd(), 'public', post.image)), post.slug).toBe(true);
      for (const target of post.related) {
        expect(slugs.has(target), `${post.slug} links to ${target}`).toBe(true);
        expect(target).not.toBe(post.slug);
      }
    }
    const pathSlugs = readingPaths.flatMap(path => path.slugs);
    expect(new Set(pathSlugs).size).toBe(pathSlugs.length);
    for (const slug of pathSlugs) expect(slugs.has(slug), slug).toBe(true);
  });

  it('reconciles the chart, sign and editable example for every case', () => {
    for (const { slug, chart } of articles) {
      if (!chart.operation) continue;
      const [left, right, answer] = chart.rows;
      if (!left || !right || !answer) throw new Error(slug);
      expect(chart.operation === '+' ? left[1] + right[1] : left[1] - right[1], slug).toBe(answer[1]);
    }
  });

  it('separates the payment budget from principal and floors unaffordable borrowing at zero', () => {
    const { calculate } = getWorksheet('capacity');
    expect(calculate(90000, 36000, 1.25, 10, 10)).toEqual([
      ['Monthly payment room', '$3,000.00'], ['Estimated principal before fees', '$227,013'],
    ]);
    expect(calculate(30000, 36000, 1.25, 0, 5)).toContainEqual(['Estimated principal before fees', '$0']);
    expect(calculate(90000, 36000, 1.25, 0, 5)).toContainEqual(['Estimated principal before fees', '$180,000']);
  });

  it('keeps existing debt in the revenue target, rejects zero margin and rounds only at display', () => {
    const { calculate } = getWorksheet('salesTarget');
    expect(calculate(500000, 10, 10, 24000, 1.25, 10)).toContainEqual(['Annual cash target', '$129,113']);
    expect(calculate(120000, 0, 10, 12000, 1.25, 20)).toContainEqual(['Annual sales target', '$150,000']);
    expect(calculate(120000, 0, 10, 12000, 1.25, 0)).toBeTypeOf('string');
  });
});
