import "./site/site.css";
import {Appearance,Brand} from "./site/Theme";
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CatiTrading } from './components/Dashboard/CatiTrading';
import './index.css';

const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <main className="min-h-screen bg-secondary p-6"><div className="mx-auto max-w-7xl"><header className="flex items-center justify-between bg-background p-4"><Brand/><Appearance/></header><CatiTrading /></div></main>
  </QueryClientProvider>,
);
