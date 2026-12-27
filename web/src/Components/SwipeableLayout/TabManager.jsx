import React, { useState, useEffect, lazy, Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import LoadingRunner from '../LoadingRunner/LoadingRunner';
import DashboardNav from '../DashboardNav/DashboardNav';

const Dashboard = lazy(() => import('../Dashboard/Dashboard'));
const Community = lazy(() => import('../Community/Community'));
const UserEventsPage = lazy(() => import('../UserEventsPage/UserEventsPage'));
const PlansPage = lazy(() => import('../Plans/PlansPage'));
const FitnessTracker = lazy(() => import('../FitnessTracker/FitnessTracker'));

const SWIPEABLE_ROUTES = [
  '/dashboard',
  '/community',
  '/user-events',
  '/plans',
  '/fitness'
];

const TabManager = () => {
  const location = useLocation();
  // Initialize with the current path if it's a tab, otherwise start empty
  const initialTabs = new Set(
    SWIPEABLE_ROUTES.includes(location.pathname) ? [location.pathname] : []
  );
  
  const [mountedTabs, setMountedTabs] = useState(initialTabs);

  // Queue mounting remaining tabs once after entering any swipeable route
  useEffect(() => {
    if (!SWIPEABLE_ROUTES.includes(location.pathname)) return undefined;
    setMountedTabs((prev) => {
      if (prev.has(location.pathname)) return prev;
      const next = new Set(prev);
      next.add(location.pathname);
      return next;
    });

    const tabsToMount = SWIPEABLE_ROUTES.filter((path) => path !== location.pathname);
    const timerIds = tabsToMount.map((path, index) =>
      setTimeout(() => {
        setMountedTabs((prev) => {
          if (prev.has(path)) return prev;
          const next = new Set(prev);
          next.add(path);
          return next;
        });
      }, 1800 + index * 800)
    );

    return () => {
      timerIds.forEach((id) => clearTimeout(id));
    };
  }, [location.pathname]);

  const activeIndex = SWIPEABLE_ROUTES.indexOf(location.pathname);

  // Render nothing if we are not on a swipeable route
  if (activeIndex === -1) {
    return null;
  }

  const getTabStyle = (path) => {
    const tabIndex = SWIPEABLE_ROUTES.indexOf(path);
    let translate = '0%';
    
    if (tabIndex < activeIndex) translate = '-100%';
    if (tabIndex > activeIndex) translate = '100%';
    
    // Only keep the active and immediately adjacent tabs visible to the browser rendering engine 
    // to improve performance, but don't use display: none so they can animate out.
    const isVisible = Math.abs(tabIndex - activeIndex) <= 1;

    return {
      position: 'absolute',
      top: 0,
      left: 0,
      width: '100%',
      height: '100%',
      overflowY: 'auto',
      overflowX: 'hidden',
      transform: `translateX(${translate})`,
      transition: 'transform 0.35s cubic-bezier(0.15, 0.3, 0.25, 1)',
      visibility: isVisible ? 'visible' : 'hidden',
      WebkitOverflowScrolling: 'touch' // Smooth scrolling on iOS
    };
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100dvh', overflow: 'hidden', backgroundColor: '#1a1a1a' }}>
      <DashboardNav />
      {mountedTabs.has('/dashboard') && (
        <div style={getTabStyle('/dashboard')}>
          <Suspense fallback={<LoadingRunner />}>
            <Dashboard />
          </Suspense>
        </div>
      )}
      {mountedTabs.has('/community') && (
        <div style={getTabStyle('/community')}>
          <Suspense fallback={<LoadingRunner />}>
            <Community />
          </Suspense>
        </div>
      )}
      {mountedTabs.has('/user-events') && (
        <div style={getTabStyle('/user-events')}>
          <Suspense fallback={<LoadingRunner />}>
            <UserEventsPage />
          </Suspense>
        </div>
      )}
      {mountedTabs.has('/plans') && (
        <div style={getTabStyle('/plans')}>
          <Suspense fallback={<LoadingRunner />}>
            <PlansPage />
          </Suspense>
        </div>
      )}
      {mountedTabs.has('/fitness') && (
        <div style={getTabStyle('/fitness')}>
          <Suspense fallback={<LoadingRunner />}>
            <FitnessTracker />
          </Suspense>
        </div>
      )}
    </div>
  );
};

export default TabManager;
