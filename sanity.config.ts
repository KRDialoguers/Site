'use client';
import { defineConfig } from 'sanity';
import { structureTool } from 'sanity/structure';
import { visionTool } from '@sanity/vision';
import { apiVersion, dataset, projectId } from './src/sanity/env';
import { schemaTypes } from './src/sanity/schemaTypes';
import { structure } from './src/sanity/structure';

export default defineConfig({
  basePath: '/studio',
  title: 'Dialoguers',
  projectId: projectId || 'not-configured',
  dataset,
  schema: {
    types: schemaTypes,
    templates: (t) => t.filter(({ schemaType }) => schemaType !== 'siteSettings' && schemaType !== 'substackPost'),
  },
  document: {
    actions: (prev, ctx) => {
      if (ctx.schemaType === 'siteSettings') return prev.filter(({ action }) => action !== 'duplicate' && action !== 'delete');
      // Substack copies are managed by the site; no publishing, duplicating or deleting by hand.
      if (ctx.schemaType === 'substackPost') return [];
      return prev;
    },
  },
  plugins: [structureTool({ structure }), visionTool({ defaultApiVersion: apiVersion })],
});
