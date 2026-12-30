import { provideRouter } from '@angular/router';
import { render } from '@testing-library/angular';
import { BookTile, type ShownBook } from './book-tile';

const SAMPLE_BOOK: ShownBook = {
  title: '森林推理大冒险',
  intro: '森林里谁拿走了小兔的篮子？',
  minGrade: { id: 'g1', name: '一年级' },
  maxGrade: { id: 'g1', name: '一年级' },
  subject: { name: '逻辑思维' },
  status: 'active',
  coverUrl: null,
};

describe('BookTile', () => {
  it('keeps focus ring unclipped and scopes hover shadow to md+ when compactPhone is enabled', async () => {
    const { container, rerender } = await render(BookTile, {
      providers: [provideRouter([])],
      inputs: { book: SAMPLE_BOOK, link: '/child/books/forest', compactPhone: true },
    });

    const compactArticle = container.querySelector('article');
    expect(compactArticle?.classList).not.toContain('md:overflow-hidden');
    expect(compactArticle?.classList).toContain('mouse:hover:-translate-y-0.5');
    expect(compactArticle?.classList).toContain('md:mouse:hover:shadow-pop');
    expect(compactArticle?.classList).not.toContain('mouse:hover:shadow-pop');

    await rerender({
      inputs: { book: SAMPLE_BOOK, link: '/books/forest', compactPhone: false },
    });

    const fullArticle = container.querySelector('article');
    expect(fullArticle?.classList).toContain('mouse:hover:-translate-y-0.5');
    expect(fullArticle?.classList).toContain('mouse:hover:shadow-pop');
    expect(fullArticle?.classList).not.toContain('md:mouse:hover:shadow-pop');
  });
});
