import { NextRequest,NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/auth/accessPolicy';
import { createServerSupabaseAdmin } from '@/lib/server/adminAccess';
import { dispatchNotificationDeliveries } from '@/lib/server/notificationDelivery';
import { deliverPortfolioAlerts } from '@/lib/server/portfolioAlert';
export const runtime='nodejs';
export const maxDuration=60;
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 if(!isCronAuthorized(request))return NextResponse.json({error:'UNAUTHORIZED'},{status:401});
 // Once an hour, before sending, so a new portfolio alert leaves in the same run. A problem here never holds up the others.
 const db=new Date().getUTCMinutes()<15?createServerSupabaseAdmin():null;
 if(db)await Promise.race([deliverPortfolioAlerts(db as never).catch(()=>console.warn('[notifications] portfolio alerts skipped')),new Promise(resolve=>{setTimeout(resolve,25_000);})]);
 try{return NextResponse.json(await dispatchNotificationDeliveries(),{headers:{'Cache-Control':'no-store'}});}
 catch{return NextResponse.json({error:'DELIVERY_UNAVAILABLE'},{status:503});}
}
