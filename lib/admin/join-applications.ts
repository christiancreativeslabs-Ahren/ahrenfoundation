import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  ilike,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
  accounts,
  joinApplicationListItems,
  joinApplications,
  programMembers,
  users,
} from "@/db/schema";
import type { LoginStatus, LoginStatusFilter } from "@/lib/admin/login-status";

export type JoinApplicationListDirection = "next" | "last";

export type JoinApplicationListInput = {
  page: number;
  limit: number;
  cursor?: string;
  direction: JoinApplicationListDirection;
  search?: string;
  applicationType?: "all" | "youth" | "mentor" | "community";
  status?: "pending" | "reviewing" | "approved" | "rejected";
  loginStatus?: LoginStatusFilter;
};

export type JoinApplicationListRow = {
  joinApplicationId: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  applicationType: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  location: string;
  status: string;
  consent: boolean;
  programMemberId: string | null;
  memberRole: string | null;
  memberStatus: string | null;
  memberCurrentStep: string | null;
  userId: string | null;
  searchText: string;
  payload: Record<string, unknown> | null;
  hasPassword: boolean;
  emailVerified: boolean;
  loginStatus: LoginStatus;
};

export type JoinApplicationListResponse = {
  items: JoinApplicationListRow[];
  totalCount: number;
  hasMore: boolean;
  nextCursor: string | null;
  page: number;
  limit: number;
  summary: {
    total: number;
    approved: number;
    rejected: number;
    reviewing: number;
    pending: number;
    youth: number;
    mentor: number;
    withMember: number;
    withoutMember: number;
    community: number;
    needsPassword: number;
  };
};

export type JoinApplicationExportRow = {
  createdAt: string;
  updatedAt: string;
  applicationType: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  location: string;
  ageRange: string;
  sex: string;
  skills: string;
  skillsOther: string;
  skillsToLearn: string;
  availability: string;
  whyJoin: string;
  faithBornAgain: string;
  faithHolySpirit: string;
  testimony: string;
  status: string;
  consent: string;
  programMemberId: string;
  memberRole: string;
  memberStatus: string;
  memberCurrentStep: string;
  userId: string;
  searchText: string;
};

function buildSearchText(input: {
  fullName: string;
  email: string;
  phoneNumber: string;
  location: string;
  applicationType: string;
  status: string;
  memberRole?: string | null;
  memberStatus?: string | null;
  memberCurrentStep?: string | null;
  payload?: Record<string, unknown> | null;
}) {
  const payloadValues = input.payload
    ? Object.values(input.payload)
        .flatMap((value) => {
          if (typeof value === "string") return [value];
          if (Array.isArray(value)) {
            return value.filter(
              (item): item is string => typeof item === "string",
            );
          }
          return [];
        })
        .join(" ")
    : "";

  return [
    input.fullName,
    input.email,
    input.phoneNumber,
    input.location,
    input.applicationType,
    input.status,
    input.memberRole ?? "",
    input.memberStatus ?? "",
    input.memberCurrentStep ?? "",
    payloadValues,
  ]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function upsertJoinApplicationListItem(joinApplicationId: string) {
  const [row] = await db
    .select({
      application: joinApplications,
      member: programMembers,
      user: users,
    })
    .from(joinApplications)
    .leftJoin(
      programMembers,
      eq(programMembers.joinApplicationId, joinApplications.id),
    )
    .leftJoin(users, eq(users.id, programMembers.userId))
    .where(eq(joinApplications.id, joinApplicationId))
    .limit(1);

  if (!row) {
    return null;
  }

  const searchText = buildSearchText({
    fullName: row.application.fullName,
    email: row.application.email,
    phoneNumber: row.application.phoneNumber,
    location: row.application.location,
    applicationType: row.application.applicationType,
    status: row.application.status,
    memberRole: row.member?.role ?? null,
    memberStatus: row.member?.status ?? null,
    memberCurrentStep: row.member?.currentStep ?? null,
    payload: row.application.payload ?? null,
  });

  const [item] = await db
    .insert(joinApplicationListItems)
    .values({
      joinApplicationId: row.application.id,
      applicationType: row.application.applicationType,
      fullName: row.application.fullName,
      email: row.application.email,
      phoneNumber: row.application.phoneNumber,
      location: row.application.location,
      status: row.application.status,
      consent: row.application.consent,
      programMemberId: row.member?.id ?? null,
      memberRole: row.member?.role ?? null,
      memberStatus: row.member?.status ?? null,
      memberCurrentStep: row.member?.currentStep ?? null,
      userId: row.member?.userId ?? row.user?.id ?? null,
      searchText,
      payload: row.application.payload ?? null,
    })
    .onConflictDoUpdate({
      target: joinApplicationListItems.joinApplicationId,
      set: {
        updatedAt: new Date(),
        applicationType: row.application.applicationType,
        fullName: row.application.fullName,
        email: row.application.email,
        phoneNumber: row.application.phoneNumber,
        location: row.application.location,
        status: row.application.status,
        consent: row.application.consent,
        programMemberId: row.member?.id ?? null,
        memberRole: row.member?.role ?? null,
        memberStatus: row.member?.status ?? null,
        memberCurrentStep: row.member?.currentStep ?? null,
        userId: row.member?.userId ?? row.user?.id ?? null,
        searchText,
        payload: row.application.payload ?? null,
      },
    })
    .returning();

  return item;
}

function normalizeCursorCursor(cursor?: string) {
  if (!cursor) return null;
  const [createdAt, joinApplicationId] = cursor.split("|");
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime()) || !joinApplicationId) return null;
  return { createdAt: date, joinApplicationId };
}

function encodeCursor(row: JoinApplicationListRow) {
  return `${new Date(row.createdAt).toISOString()}|${row.joinApplicationId}`;
}

// export async function getJoinApplicationListData(
//   input: JoinApplicationListInput,
// ): Promise<JoinApplicationListResponse> {
//   const cursor = normalizeCursorCursor(input.cursor);
//   const search = input.search?.trim();

//   const filters = [
//     input.applicationType && input.applicationType !== "all"
//       ? eq(joinApplicationListItems.applicationType, input.applicationType)
//       : undefined,
//     input.status
//       ? eq(joinApplicationListItems.status, input.status)
//       : undefined,
//     search
//       ? or(
//           ilike(joinApplicationListItems.searchText, `%${search}%`),
//           ilike(joinApplicationListItems.fullName, `%${search}%`),
//           ilike(joinApplicationListItems.email, `%${search}%`),
//           ilike(joinApplicationListItems.phoneNumber, `%${search}%`),
//           ilike(joinApplicationListItems.location, `%${search}%`),
//         )
//       : undefined,
//     cursor
//       ? or(
//           lt(joinApplicationListItems.createdAt, cursor.createdAt),
//           and(
//             eq(joinApplicationListItems.createdAt, cursor.createdAt),
//             lt(
//               joinApplicationListItems.joinApplicationId,
//               cursor.joinApplicationId,
//             ),
//           ),
//         )
//       : undefined,
//   ].filter(Boolean);

//   const whereClause = filters.length ? and(...filters) : undefined;

//   const [summaryRow] = await db
//     .select({
//       total: sql<number>`coalesce(count(*), 0)`,
//       approved: sql<number>`coalesce(sum(case when ${joinApplicationListItems.status} = 'approved' then 1 else 0 end), 0)`,
//       rejected: sql<number>`coalesce(sum(case when ${joinApplicationListItems.status} = 'rejected' then 1 else 0 end), 0)`,
//       reviewing: sql<number>`coalesce(sum(case when ${joinApplicationListItems.status} = 'reviewing' then 1 else 0 end), 0)`,
//       pending: sql<number>`coalesce(sum(case when ${joinApplicationListItems.status} = 'pending' then 1 else 0 end), 0)`,
//       youth: sql<number>`coalesce(sum(case when ${joinApplicationListItems.applicationType} = 'youth' then 1 else 0 end), 0)`,
//       mentor: sql<number>`coalesce(sum(case when ${joinApplicationListItems.applicationType} = 'mentor' then 1 else 0 end), 0)`,
//       withMember: sql<number>`coalesce(sum(case when ${joinApplicationListItems.programMemberId} is not null then 1 else 0 end), 0)`,
//       withoutMember: sql<number>`coalesce(sum(case when ${joinApplicationListItems.programMemberId} is null then 1 else 0 end), 0)`,
//     })
//     .from(joinApplicationListItems)
//     .where(whereClause);

//   const totalCount = Number(summaryRow?.total ?? 0);

//   const baseQuery = db
//     .select()
//     .from(joinApplicationListItems)
//     .where(whereClause);

//   const rows =
//     input.direction === "last" && !cursor
//       ? await baseQuery
//           .orderBy(
//             asc(joinApplicationListItems.createdAt),
//             asc(joinApplicationListItems.joinApplicationId),
//           )
//           .offset(Math.max(0, totalCount - input.limit))
//           .limit(input.limit)
//       : await baseQuery
//           .orderBy(
//             desc(joinApplicationListItems.createdAt),
//             desc(joinApplicationListItems.joinApplicationId),
//           )
//           .limit(input.limit + 1);

//   const hasMore =
//     input.direction === "last" && !cursor ? false : rows.length > input.limit;
//   const items =
//     input.direction === "last" && !cursor
//       ? (rows as JoinApplicationListRow[])
//       : ((hasMore ? rows.slice(0, -1) : rows) as JoinApplicationListRow[]);
//   const nextCursor = hasMore ? encodeCursor(items.at(-1)!) : null;

//   return {
//     items,
//     totalCount,
//     hasMore,
//     nextCursor,
//     page: input.page,
//     limit: input.limit,
//     summary: {
//       total: Number(summaryRow?.total ?? 0),
//       approved: Number(summaryRow?.approved ?? 0),
//       rejected: Number(summaryRow?.rejected ?? 0),
//       reviewing: Number(summaryRow?.reviewing ?? 0),
//       pending: Number(summaryRow?.pending ?? 0),
//       youth: Number(summaryRow?.youth ?? 0),
//       mentor: Number(summaryRow?.mentor ?? 0),
//       withMember: Number(summaryRow?.withMember ?? 0),
//       withoutMember: Number(summaryRow?.withoutMember ?? 0),
//     },
//   };
// }

// Written as plain SQL with explicit aliases. When selecting from a single
// table, Drizzle strips table qualifiers from interpolated columns, which
// breaks correlated subqueries.
const LIST = `"join_application_list_item"`;

const hasPasswordSql = sql<boolean>`exists (
  select 1
  from "account" a
  inner join "user" u on u."id" = a."user_id"
  where lower(u."email") = lower(${sql.raw(LIST)}."email")
    and a."provider_id" = 'credential'
    and a."password" is not null
)`;

const emailVerifiedSql = sql<boolean>`coalesce((
  select bool_or(u."email_verified")
  from "user" u
  where lower(u."email") = lower(${sql.raw(LIST)}."email")
), false)`;

// Same order as deriveLoginStatus() in lib/admin/login-status.ts
const loginStatusSql = sql<LoginStatus>`case
  when ${sql.raw(LIST)}."program_member_id" is null then 'no_member'
  when not ${hasPasswordSql} then 'no_password'
  when not ${emailVerifiedSql} then 'email_unverified'
  when coalesce(${sql.raw(LIST)}."member_status", '') in ('verified_member', 'verified_mentor', 'completed') then 'can_log_in'
  else 'awaiting_approval'
end`;

export async function getJoinApplicationListData(
  input: JoinApplicationListInput,
): Promise<JoinApplicationListResponse> {
  const cursor = normalizeCursorCursor(input.cursor);
  const search = input.search?.trim();

  const filters = [
    input.applicationType && input.applicationType !== "all"
      ? eq(joinApplicationListItems.applicationType, input.applicationType)
      : undefined,
    input.status
      ? eq(joinApplicationListItems.status, input.status)
      : undefined,
    input.loginStatus
      ? sql`${loginStatusSql} = ${input.loginStatus}`
      : undefined,
    search
      ? or(
          ilike(joinApplicationListItems.searchText, `%${search}%`),
          ilike(joinApplicationListItems.fullName, `%${search}%`),
          ilike(joinApplicationListItems.email, `%${search}%`),
          ilike(joinApplicationListItems.phoneNumber, `%${search}%`),
          ilike(joinApplicationListItems.location, `%${search}%`),
        )
      : undefined,
    cursor
      ? or(
          lt(joinApplicationListItems.createdAt, cursor.createdAt),
          and(
            eq(joinApplicationListItems.createdAt, cursor.createdAt),
            lt(
              joinApplicationListItems.joinApplicationId,
              cursor.joinApplicationId,
            ),
          ),
        )
      : undefined,
  ].filter(Boolean);

  const whereClause = filters.length ? and(...filters) : undefined;

  const [summaryRow] = await db
    .select({
      total: sql<number>`coalesce(count(*), 0)`,
      approved: sql<number>`coalesce(sum(case when ${joinApplicationListItems.status} = 'approved' then 1 else 0 end), 0)`,
      rejected: sql<number>`coalesce(sum(case when ${joinApplicationListItems.status} = 'rejected' then 1 else 0 end), 0)`,
      reviewing: sql<number>`coalesce(sum(case when ${joinApplicationListItems.status} = 'reviewing' then 1 else 0 end), 0)`,
      pending: sql<number>`coalesce(sum(case when ${joinApplicationListItems.status} = 'pending' then 1 else 0 end), 0)`,
      youth: sql<number>`coalesce(sum(case when ${joinApplicationListItems.applicationType} = 'youth' then 1 else 0 end), 0)`,
      mentor: sql<number>`coalesce(sum(case when ${joinApplicationListItems.applicationType} = 'mentor' then 1 else 0 end), 0)`,
      community: sql<number>`coalesce(sum(case when ${joinApplicationListItems.applicationType} = 'community' then 1 else 0 end), 0)`,
      needsPassword: sql<number>`coalesce(sum(case when ${loginStatusSql} = 'no_password' then 1 else 0 end), 0)`,
      withMember: sql<number>`coalesce(sum(case when ${joinApplicationListItems.programMemberId} is not null then 1 else 0 end), 0)`,
      withoutMember: sql<number>`coalesce(sum(case when ${joinApplicationListItems.programMemberId} is null then 1 else 0 end), 0)`,
    })
    .from(joinApplicationListItems)
    .where(whereClause);

  const totalCount = Number(summaryRow?.total ?? 0);

  const baseQuery = db
    .select({
      ...getTableColumns(joinApplicationListItems),
      hasPassword: hasPasswordSql,
      emailVerified: emailVerifiedSql,
      loginStatus: loginStatusSql,
    })
    .from(joinApplicationListItems)
    .where(whereClause);

  const rows =
    input.direction === "last" && !cursor
      ? await baseQuery
          .orderBy(
            asc(joinApplicationListItems.createdAt),
            asc(joinApplicationListItems.joinApplicationId),
          )
          .offset(Math.max(0, totalCount - input.limit))
          .limit(input.limit)
      : await baseQuery
          .orderBy(
            desc(joinApplicationListItems.createdAt),
            desc(joinApplicationListItems.joinApplicationId),
          )
          .limit(input.limit + 1);

  const normalized = rows.map((row) => ({
    ...row,
    hasPassword: Boolean(row.hasPassword),
    emailVerified: Boolean(row.emailVerified),
  })) as JoinApplicationListRow[];

  const hasMore =
    input.direction === "last" && !cursor
      ? false
      : normalized.length > input.limit;
  const items =
    input.direction === "last" && !cursor
      ? normalized
      : hasMore
        ? normalized.slice(0, -1)
        : normalized;
  const nextCursor = hasMore ? encodeCursor(items.at(-1)!) : null;

  return {
    items,
    totalCount,
    hasMore,
    nextCursor,
    page: input.page,
    limit: input.limit,
    summary: {
      total: Number(summaryRow?.total ?? 0),
      approved: Number(summaryRow?.approved ?? 0),
      rejected: Number(summaryRow?.rejected ?? 0),
      reviewing: Number(summaryRow?.reviewing ?? 0),
      pending: Number(summaryRow?.pending ?? 0),
      youth: Number(summaryRow?.youth ?? 0),
      mentor: Number(summaryRow?.mentor ?? 0),
      community: Number(summaryRow?.community ?? 0),
      needsPassword: Number(summaryRow?.needsPassword ?? 0),
      withMember: Number(summaryRow?.withMember ?? 0),
      withoutMember: Number(summaryRow?.withoutMember ?? 0),
    },
  };
}

export async function getJoinApplicationEmails() {
  const applications = await db
    .select({
      email: joinApplications.email,
    })
    .from(joinApplications);

  return applications.map((application) => application.email);
}

export async function getJoinApplicationExportRows(
  input: Pick<
    JoinApplicationListInput,
    "search" | "applicationType" | "status"
  >,
): Promise<JoinApplicationExportRow[]> {
  const search = input.search?.trim();

  const filters = [
    input.applicationType && input.applicationType !== "all"
      ? eq(joinApplicationListItems.applicationType, input.applicationType)
      : undefined,
    input.status
      ? eq(joinApplicationListItems.status, input.status)
      : undefined,
    search
      ? or(
          ilike(joinApplicationListItems.searchText, `%${search}%`),
          ilike(joinApplicationListItems.fullName, `%${search}%`),
          ilike(joinApplicationListItems.email, `%${search}%`),
          ilike(joinApplicationListItems.phoneNumber, `%${search}%`),
          ilike(joinApplicationListItems.location, `%${search}%`),
        )
      : undefined,
  ].filter(Boolean);

  const whereClause = filters.length ? and(...filters) : undefined;

  const rows = await db
    .select()
    .from(joinApplicationListItems)
    .where(whereClause)
    .orderBy(
      desc(joinApplicationListItems.createdAt),
      desc(joinApplicationListItems.joinApplicationId),
    );

  return rows.map((row) => {
    const payload = row.payload ?? {};

    return {
      createdAt: new Date(row.createdAt).toISOString(),
      updatedAt: new Date(row.updatedAt).toISOString(),
      applicationType: row.applicationType,
      fullName: row.fullName,
      email: row.email,
      phoneNumber: row.phoneNumber,
      location: row.location,
      ageRange: String(payload.ageRange ?? ""),
      sex: String(payload.sex ?? ""),
      skills: Array.isArray(payload.skills) ? payload.skills.join(", ") : "",
      skillsOther: String(payload.skillsOther ?? ""),
      skillsToLearn: String(payload.skillsToLearn ?? ""),
      availability: Array.isArray(payload.availability)
        ? payload.availability.join(", ")
        : "",
      whyJoin: String(payload.whyJoin ?? ""),
      faithBornAgain: String(payload.faithBornAgain ?? ""),
      faithHolySpirit: String(payload.faithHolySpirit ?? ""),
      testimony: String(payload.testimony ?? ""),
      status: row.status,
      consent: row.consent ? "Yes" : "No",
      programMemberId: row.programMemberId ?? "",
      memberRole: row.memberRole ?? "",
      memberStatus: row.memberStatus ?? "",
      memberCurrentStep: row.memberCurrentStep ?? "",
      userId: row.userId ?? "",
      searchText: row.searchText,
    };
  });
}

export async function syncJoinApplicationProjection(joinApplicationId: string) {
  return upsertJoinApplicationListItem(joinApplicationId);
}
