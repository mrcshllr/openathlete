'use client';

import { coachedAthleteId } from '@/components/mobile/app-navigation';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { useSpaceContext } from '@/contexts/space';
import { SIDEBAR_OPEN_STATES, getItem, setItem } from '@/utils/local-storage';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { UserRole } from '@openathlete/shared';

export function NavMain({
  items,
}: {
  items: {
    title: string;
    url?: string;
    icon?: LucideIcon;
    isActive?: boolean;
    /** Sections of the URL (/dashboard/<section>) that light this entry up */
    sections?: string[];
    spaces?: UserRole[];
    items?: {
      title: string;
      url: string;
      icon?: LucideIcon;
    }[];
  }[];
}) {
  const { space } = useSpaceContext();
  const { pathname } = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();
  // One entry can hold several pages, as Progress holds the statistics,
  // records and metrics; an athlete a coach looks at has their own tabs
  const section = pathname.split('/')[2];
  const isCurrent = (item: { url?: string; sections?: string[] }) =>
    pathname === item.url ||
    (!!item.sections?.includes(section) && !coachedAthleteId(pathname));

  const [openStates, setOpenStates] = useState<Record<string, boolean>>(() => {
    const stored = getItem(SIDEBAR_OPEN_STATES);
    return stored ? JSON.parse(stored) : {};
  });

  const handleOpenChange = (itemTitle: string, isOpen: boolean) => {
    const newStates = { ...openStates, [itemTitle]: isOpen };
    setOpenStates(newStates);
    setItem(SIDEBAR_OPEN_STATES, JSON.stringify(newStates));
  };

  const handleLinkClick = () => {
    // Close sidebar on mobile when clicking a link
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  return (
    <SidebarGroup>
      <SidebarMenu>
        {items
          .filter((item) => !item.spaces || item.spaces.includes(space))
          .map((item) =>
            item.items ? (
              <Collapsible
                key={item.title}
                asChild
                open={openStates[item.title] ?? true}
                onOpenChange={(isOpen) => handleOpenChange(item.title, isOpen)}
                className="group/collapsible"
              >
                <SidebarMenuItem>
                  <CollapsibleTrigger asChild>
                    <SidebarMenuButton
                      tooltip={item.title}
                      className={
                        isMobile
                          ? 'min-h-11 text-base'
                          : item.isActive
                            ? 'active-class'
                            : ''
                      }
                    >
                      {item.icon && <item.icon />}
                      <span>{item.title}</span>
                      <ChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      {item.items?.map((subItem) => (
                        <SidebarMenuSubItem key={subItem.title}>
                          <SidebarMenuSubButton
                            asChild
                            isActive={pathname === subItem.url}
                            className={
                              isMobile ? 'min-h-11 text-base' : undefined
                            }
                          >
                            <Link
                              to={subItem.url}
                              aria-current={
                                pathname === subItem.url ? 'page' : undefined
                              }
                              onClick={handleLinkClick}
                            >
                              {subItem.icon && <subItem.icon />}
                              <span>{subItem.title}</span>
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      ))}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </SidebarMenuItem>
              </Collapsible>
            ) : (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  asChild
                  isActive={isCurrent(item)}
                  className={isMobile ? 'min-h-11 text-base' : undefined}
                >
                  <Link
                    to={item.url || '#'}
                    aria-current={isCurrent(item) ? 'page' : undefined}
                    onClick={handleLinkClick}
                    className="flex items-center gap-2"
                  >
                    {item.icon && <item.icon />}
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ),
          )}
      </SidebarMenu>
    </SidebarGroup>
  );
}
