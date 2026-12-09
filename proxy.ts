import { clerkMiddleware } from "@clerk/nextjs/server";

export default clerkMiddleware();

export const config = { matcher: ["/", "/my-listings/:path*", "/my-requests", "/incoming-requests", "/admin"] };
