'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import { User } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Plus, FileText, Users, Palette } from 'lucide-react';
import Link from 'next/link';
import { CatalogNotice } from '@/components/templates/catalog-notice';

/**
 * New Campaign page - protected route that requires authentication
 * Shows campaign creation options and guides users through the process
 */
export default function NewCampaignPage() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const supabase = createClient();

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        
        if (!user) {
          // Redirect to home with auth modal
          router.replace('/?auth=login&redirectedFrom=/new-campaign');
          return;
        }
        
        setUser(user);
      } catch (error) {
        console.error('Error checking authentication:', error);
        router.replace('/?auth=login&redirectedFrom=/new-campaign');
      } finally {
        setIsLoading(false);
      }
    };

    checkAuth();
  }, [router, supabase.auth]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex items-center gap-2">
          <Loader2 className="h-6 w-6 animate-spin" />
          <span>Loading...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return null; // Will redirect in useEffect
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Plan a campaign</h1>
        <CatalogNotice />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Quick Start Option */}
        <Card className="flex flex-col">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Plus className="h-5 w-5 text-yellow-500" />
              <CardTitle>Campaign draft</CardTitle>
            </div>
            <CardDescription>
              Prepare a draft with your own mailing list.
            </CardDescription>
          </CardHeader>
          <CardContent className="mt-auto">
            <Button className="w-full" asChild>
              <Link href="/orders/new?source=dashboard_create_new">
                Start a draft
              </Link>
            </Button>
          </CardContent>
        </Card>

        {/* Customer contacts */}
        <Card className="flex flex-col">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-blue-500" />
              <CardTitle>Your Contacts</CardTitle>
            </div>
            <CardDescription>
              Upload a file, select a saved list, or enter addresses manually.
            </CardDescription>
          </CardHeader>
          <CardContent className="mt-auto">
            <Button variant="outline" className="w-full" asChild>
              <Link href="/orders/new">
                Choose Contacts
              </Link>
            </Button>
          </CardContent>
        </Card>

        {/* Custom Design Option */}
        <Card className="flex flex-col">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Palette className="h-5 w-5 text-purple-500" />
              <CardTitle>Saved design</CardTitle>
            </div>
            <CardDescription>
              Use the same browser and account where you saved your design.
            </CardDescription>
          </CardHeader>
          <CardContent className="mt-auto">
            <Button variant="outline" className="w-full" asChild>
              <Link href="/design/customize">
                Open the designer
              </Link>
            </Button>
          </CardContent>
        </Card>

        {/* Template Gallery Option */}
        <Card className="flex flex-col">
          <CardHeader>
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-green-500" />
              <CardTitle>Design ideas</CardTitle>
            </div>
            <CardDescription>
              Explore writing tips for letters and postcards.
            </CardDescription>
          </CardHeader>
          <CardContent className="mt-auto">
            <Button variant="outline" className="w-full" asChild>
              <Link href="/templates">
                Browse design ideas
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <p className="mt-6 text-sm text-muted-foreground">
        For artwork saved with an order, reopen the order draft. Gallery ideas are for reference only.
      </p>
    </div>
  );
}
