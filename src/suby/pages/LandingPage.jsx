import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import TopBar from '../components/TopBar';
import ItemsDisplay from '../components/ItemsDisplay';
import Chains from '../components/Chains';
import FirmCollections from '../components/FirmCollections';
import ColdStartBanner from '../../components/ColdStartBanner';
import HeroSection from '../../components/HeroSection';
import Footer from '../../components/Footer';
import PageTransition from '../../components/PageTransition';
import { useVendors } from '../../context/VendorContext';
import { scrollToRestaurants } from '../../utils/scrollToRestaurants';

const LandingPage = () => {
  const { isColdStarting, ensureVendorsLoaded } = useVendors();
  const location = useLocation();

  useEffect(() => {
    const controller = new AbortController();
    ensureVendorsLoaded(controller.signal);
    return () => controller.abort();
  }, [ensureVendorsLoaded]);

  // Handle cross-route navigation to /#restaurants (React Router does not auto-scroll hashes)
  useEffect(() => {
    if (location.hash !== '#restaurants') return undefined;
    const frameId = window.requestAnimationFrame(() => {
      scrollToRestaurants();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [location.hash]);

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <TopBar />
      <ColdStartBanner visible={isColdStarting} />

      <PageTransition className="flex-1">
        <main className="mx-auto max-w-7xl px-4 pb-8 sm:px-6 lg:px-8">
          <HeroSection />
          <ItemsDisplay />
          <Chains />
          <FirmCollections />
        </main>
      </PageTransition>

      <Footer />
    </div>
  );
};

export default LandingPage;
