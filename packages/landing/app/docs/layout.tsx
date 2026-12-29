import { List } from "@phosphor-icons/react/dist/ssr"
import { DocsSidebar } from "@/components/docs/docs-sidebar"
import { DocsTabs } from "@/components/docs/docs-tabs"
import { SearchDialog } from "@/components/docs/search"
import { SiteHeader } from "@/components/site-header"
import { getNav } from "@/lib/docs"

export default function DocsLayout({ children }: LayoutProps<"/docs">) {
  const nav = getNav()

  return (
    <>
      <SiteHeader wide />
      <div className="sticky top-16 z-30 border-b border-line bg-white/90 backdrop-blur-md">
        <DocsTabs nav={nav} />
      </div>

      <div className="mx-auto max-w-[1400px] lg:grid lg:grid-cols-[272px_1fr]">
        <aside className="sticky top-28 hidden h-[calc(100dvh-7rem)] overflow-y-auto border-r border-line lg:block">
          <DocsSidebar nav={nav} />
        </aside>

        {/* Below lg the same sidebar folds into a menu above the page. */}
        <details className="group border-b border-line lg:hidden">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
            <List size={16} /> Pages in this section
          </summary>
          <DocsSidebar nav={nav} />
        </details>

        <div id="main" className="min-w-0">
          {children}
        </div>
      </div>
      <SearchDialog />
    </>
  )
}
