import React from 'react';
import { Link } from 'react-router-dom';
import { Home, UtensilsCrossed } from 'lucide-react';
import TopBar from '../components/TopBar';
import Footer from '../../components/Footer';
import PageTransition from '../../components/PageTransition';

const NotFound = () => {
  return (
    <div className="flex min-h-screen flex-col bg-stone-50 dark:bg-stone-950">
      <TopBar />
      <PageTransition className="flex-1">
        <main className="mx-auto flex max-w-lg flex-col items-center justify-center px-4 py-24 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-stone-200 bg-white text-orange-700 dark:border-stone-700 dark:bg-stone-900 dark:text-orange-400">
            <UtensilsCrossed className="h-7 w-7" aria-hidden="true" />
          </div>
          <p className="mt-6 text-sm font-bold tabular-nums text-orange-700 dark:text-orange-400">
            404 · Page not found
          </p>
          <h1 className="mt-2 font-[var(--font-display)] text-3xl font-bold text-stone-900 dark:text-stone-100">
            Page not found
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
            The page you are looking for does not exist or has been moved.
          </p>
          <Link
            to="/"
            className="mt-7 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-orange-700 px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            Back to restaurants
          </Link>
        </main>
      </PageTransition>
      <Footer />
    </div>
  );
};

export default NotFound;
