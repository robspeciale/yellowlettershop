/**
 * AuthenticatedRedirect Component
 * 
 * Redirects authenticated users from marketing pages to their dashboard.
 * This ensures logged-in users don't get stuck on the homepage.
 */

'use client';

import { Component, useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';

interface AuthenticatedRedirectProps {
  /** Page to redirect to when authenticated (default: '/dashboard') */
  redirectTo?: string;
  /** Whether to show loading state during redirect */
  showLoading?: boolean;
}

class RedirectBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.warn('Auth redirect error:', error);
  }

  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

export function AuthenticatedRedirect(props: AuthenticatedRedirectProps) {
  // Marketing previews can omit auth configuration or the Next router provider.
  return <RedirectBoundary><RedirectWhenAuthenticated {...props} /></RedirectBoundary>;
}

function RedirectWhenAuthenticated({
  redirectTo = '/dashboard',
  showLoading = false 
}: AuthenticatedRedirectProps) {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    // Wait for auth state to be determined
    if (isLoading) return;

    // Redirect authenticated users to dashboard
    if (isAuthenticated) {
      router.replace(redirectTo); // Use replace instead of push to avoid back button issues
    }
  }, [isAuthenticated, isLoading, router, redirectTo]);

  // Show loading indicator during redirect if requested
  if (showLoading && isLoading) {
    return (
      <div className="fixed inset-0 bg-white/80 backdrop-blur-sm z-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-yellow-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  // The surrounding page stays visible while auth resolves or navigation starts.
  return null;
}
