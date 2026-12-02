'use client';

// Where the news components link to. On the website: /news and /news/<slug>.
// Inside the dashboard (components/news/DashboardNews) the same components
// are given /church-news instead, so a signed-in reader never leaves it.
// Sharing always uses the public address (ShareBar's `path`).

import { createContext, useContext } from 'react';
import { articlePath } from '@/lib/news';

export const PUBLIC_NEWS_PATHS = {
  home: '/',
  list: '/news',
  story: articlePath,
  events: '/#news',
};

export const NewsPathsContext = createContext(PUBLIC_NEWS_PATHS);
export const useNewsPaths = () => useContext(NewsPathsContext);
