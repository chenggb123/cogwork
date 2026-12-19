import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';

import ResizableComposerFrame from './ResizableComposerFrame';

describe('ResizableComposerFrame', () => {
  test('keeps both resize handles visually hidden until the edge is hovered or focused', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        ResizableComposerFrame,
        null,
        React.createElement('div', null, 'composer'),
      ),
    );

    expect(html).toContain('data-composer-resize-handle="left"');
    expect(html).toContain('data-composer-resize-handle="right"');
    expect(html).toContain('opacity-0');
    expect(html).toContain('group-hover:opacity-100');
    expect(html).toContain('group-focus-visible:opacity-100');
    expect(html).toContain('cursor-ew-resize');
  });
});
