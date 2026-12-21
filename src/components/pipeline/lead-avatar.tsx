import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import type { Lead } from '@/lib/crm-types';
import { avatarStyle, initials } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Lead photo from WhatsApp, with the initials as a fallback when there is none. */
export function LeadAvatar({
  lead,
  className,
}: {
  lead: Pick<Lead, 'name' | 'phone' | 'username' | 'picture_url'>;
  className?: string;
}) {
  return (
    <Avatar className={cn('size-8', className)}>
      {lead.picture_url && <AvatarImage src={lead.picture_url} alt="" referrerPolicy="no-referrer" />}
      <AvatarFallback className="text-xs font-medium" style={avatarStyle(lead.phone ?? lead.username ?? lead.name)}>
        {initials(lead.name ?? '')}
      </AvatarFallback>
    </Avatar>
  );
}
