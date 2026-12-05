import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth-options";
import { sendGuestReviewRequestWithAuthServer } from "@/lib/loyalty-api/guests";
import { requireLoyaltyRestaurantAccess } from "@/lib/loyalty-api/restaurant-access";

type Props = { params: Promise<{ guestId: string }> };

export async function POST(req: Request, { params }: Props) {
  const session = await getServerSession(authOptions);
  const token = session?.accessToken;
  if (!token) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!session.user?.isOwner) {
    return NextResponse.json(
      {
        error: "owner_forbidden",
        message: "Only owner accounts can send review requests",
      },
      { status: 403 },
    );
  }

  const { guestId } = await params;
  const access = await requireLoyaltyRestaurantAccess(token);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error, message: access.message },
      { status: access.status },
    );
  }

  const body = (await req.json().catch(() => null)) as { externalOrderId?: unknown } | null;
  const externalOrderId =
    typeof body?.externalOrderId === "string" ? body.externalOrderId.trim() : "";
  if (!externalOrderId) {
    return NextResponse.json(
      { error: "validation_error", message: "externalOrderId is required" },
      { status: 400 },
    );
  }

  const result = await sendGuestReviewRequestWithAuthServer(
    token,
    access.restaurantId,
    guestId,
    { externalOrderId },
  );
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status },
    );
  }
  return NextResponse.json(result.data, {
    status: result.data.ok === false ? 409 : 200,
  });
}
