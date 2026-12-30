import Link from "next/link"
import { ArrowRight, Palette, Search } from "lucide-react"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export function CatalogNotice() {
  return (
    <p className="max-w-2xl leading-relaxed text-gray-700 dark:text-gray-300">
      New print designs and orders are paused while we confirm sizes and prices.
    </p>
  )
}

const choices = [
  {
    href: "/design/customize",
    icon: Palette,
    title: "Return to a saved design",
    description: "Use the same account and browser where you saved your design. For artwork in an order, reopen that draft.",
    action: "Open the designer",
  },
  {
    href: "/templates",
    icon: Search,
    title: "Find a campaign idea",
    description: "Browse letter and postcard ideas by topic. See what to include and how to invite a response.",
    action: "Browse design ideas",
  },
]

export function DesignChoices() {
  return (
    <div className="flex w-full max-w-4xl flex-col items-center gap-6">
      <CatalogNotice />
      <div className="grid w-full gap-6 text-left md:grid-cols-2">
        {choices.map(({ href, icon: Icon, title, description, action }) => (
          <Link key={href} href={href} prefetch={false}
            className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4">
            <Card className="h-full group-hover:border-yellow-500 group-hover:shadow-md motion-safe:transition-shadow">
              <CardHeader className="flex h-full items-start gap-2">
                <span className="rounded-md bg-yellow-400/20 p-3 text-yellow-800 dark:text-yellow-300">
                  <Icon className="h-7 w-7" aria-hidden="true" />
                </span>
                <CardTitle className="text-2xl leading-tight">{title}</CardTitle>
                <CardDescription className="flex-1 text-base text-gray-600 dark:text-gray-300">{description}</CardDescription>
                <span className="flex items-center gap-2 pt-3 font-semibold group-hover:underline">
                  {action} <ArrowRight aria-hidden="true" className="h-5 w-5" />
                </span>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
