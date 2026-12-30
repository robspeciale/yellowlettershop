import { redirect } from 'next/navigation';
import { createServerClient } from '@/utils/supabase/server';
import { DesignChoices } from '@/components/templates/catalog-notice';
import { PricingSection } from '@/components/pricing/pricing-section';
import { BackgroundSwitcher } from '@/components/background-switcher/BackgroundSwitcher';

export default async function HomePage() {
  // Check if user is authenticated and redirect to dashboard
  try {
    const supabase = await createServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    
    // Only redirect if we have a valid user with no errors
    if (user && !error) {
      redirect('/dashboard');
    }
  } catch {
    // Silently handle redirect operations - they're expected
  }
  return (
    <div className='relative flex flex-col min-h-screen'>
      <BackgroundSwitcher />
      <div className='relative flex-1' style={{ zIndex: 10 }}>
        <section className='w-full py-20 md:py-32 lg:py-40'>
          <div className='container px-4 md:px-6'>
            <div className='flex flex-col items-center space-y-6 text-center'>
              <div className='space-y-4'>
                <h1 className='text-4xl font-bold tracking-tighter sm:text-5xl md:text-6xl lg:text-7xl text-gray-900 dark:text-gray-50'>
                  Plan your direct mail campaign
                </h1>
              </div>
              <DesignChoices />
            </div>
          </div>
        </section>
        <div className='relative z-10 -mt-16'>
          <div className='pt-16 pb-0'>
            <PricingSection />
          </div>
        </div>
      </div>
    </div>
  );
}
