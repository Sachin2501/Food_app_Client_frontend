import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { VendorOwnerProvider, useVendorOwner } from './VendorOwnerContext';
import VendorSidebar from './VendorSidebar';
import VendorNavbar from './VendorNavbar';

function VendorLayoutShell() {
  const { logout } = useAuth();
  const { restaurant } = useVendorOwner();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = () => logout('/');

  return (
    <div className="flex min-h-screen bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <VendorSidebar
        restaurant={restaurant}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onLogout={handleLogout}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <VendorNavbar
          onOpenMobile={() => setMobileMenuOpen(true)}
          onLogout={handleLogout}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default function VendorLayout() {
  return (
    <VendorOwnerProvider>
      <VendorLayoutShell />
    </VendorOwnerProvider>
  );
}
