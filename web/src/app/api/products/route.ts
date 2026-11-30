import { NextResponse } from "next/server";
import { db } from "../../../lib/db";
export async function GET() {
  try {
    const products = await db.product.findMany({
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ products }, { status: 200 });
  } catch (error) {
    console.error("GET /api/products error:", error);
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Không thể tải danh sách sản phẩm",
        },
      },
      { status: 500 }
    );
  }
}