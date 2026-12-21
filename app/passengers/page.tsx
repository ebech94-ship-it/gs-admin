
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { collection, getDocs, Timestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import AdminGate from "@/components/AdminGate";


type DateValue = Timestamp | Date | string | null | undefined;


type Passenger = {
  id: string;
  fullName?: string;
  name?: string;
  email?: string;
  phone?: string;
  role?: string;
  accountStatus?: string;
  verificationStatus?: string;
  verification?: string;
  createdAt?: DateValue;
};

type Booking = {
  id: string;
  passengerId?: string;
  userId?: string;
  totalAmount?: number;
  paymentStatus?: string;
};

type Verification = {
  userId?: string;
  documentType?: string;
  images?: Record<string, { publicId?: string; assetId?: string }>;
  status?: string;
  rejectionReason?: string;
  submittedAt?: DateValue;
  reviewedAt?: DateValue;
  reviewedBy?: string;
};

type Filter =
  | "all"
  | "pending"
  | "verified"
  | "rejected"
  | "unsubmitted";

const API = "https://gs-backend-5tii.onrender.com";

function dateText(value: DateValue) {
  if (!value) return "—";

  try {
    const date =
      value instanceof Timestamp
        ? value.toDate()
        : value instanceof Date
          ? value
          : new Date(value);

    return Number.isNaN(date.getTime())
      ? "—"
      : date.toLocaleDateString();
  } catch {
    return "—";
  }
}

function statusOf(
  passenger: Passenger,
  verification?: Verification
) {
  const status =
    verification?.status ||
    passenger.verificationStatus ||
    passenger.verification ||
    "";

  if (status === "verified" || status === "approved") {
    return "verified";
  }

  if (status === "rejected") return "rejected";
  if (status === "pending") return "pending";

  return "unsubmitted";
}

function Status({ value }: { value: string }) {
  const styles: Record<string, string> = {
    verified: "bg-blue-100 text-blue-800",
    pending: "bg-amber-100 text-amber-800",
    rejected: "bg-red-100 text-red-800",
    unsubmitted: "bg-slate-100 text-slate-600",
  };

  const labels: Record<string, string> = {
    verified: "Verified",
    pending: "Pending review",
    rejected: "Rejected",
    unsubmitted: "Not submitted",
  };

  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${
        styles[value] || styles.unsubmitted
      }`}
    >
      {labels[value] || value}
    </span>
  );
}

function PassengersContent() {
  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [verifications, setVerifications] = useState<
    Record<string, Verification>
  >({});

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const [selected, setSelected] = useState<Passenger | null>(null);
  const [documentUrls, setDocumentUrls] = useState<
    Record<string, string>
  >({});
  const [loadingDocuments, setLoadingDocuments] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);

    setError("");

    try {
      const [usersSnap, bookingsSnap, verificationSnap] =
        await Promise.all([
          getDocs(collection(db, "users")),
          getDocs(collection(db, "bookings")),
          getDocs(collection(db, "identityVerifications")),
        ]);

      const userList = usersSnap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        })) as Passenger[];

      const passengerList = userList.filter(
        (user) => !user.role || user.role === "passenger"
      );

      const verificationMap: Record<string, Verification> = {};

      verificationSnap.docs.forEach((item) => {
        verificationMap[item.id] = item.data() as Verification;
      });

      setPassengers(passengerList);
      setBookings(
        bookingsSnap.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        })) as Booking[]
      );
      setVerifications(verificationMap);
      } catch (err: unknown) {
      console.error("Passenger loading error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Could not load passenger records."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

useEffect(() => {
  const timer = window.setTimeout(() => {
    void loadData();
  }, 0);

  return () => window.clearTimeout(timer);
}, [loadData]);

  const counts = useMemo(() => {
    const result = {
      all: passengers.length,
      pending: 0,
      verified: 0,
      rejected: 0,
      unsubmitted: 0,
    };

    passengers.forEach((passenger) => {
      const status = statusOf(
        passenger,
        verifications[passenger.id]
      );

      result[status as keyof typeof result]++;
    });

    return result;
  }, [passengers, verifications]);

  const filteredPassengers = useMemo(() => {
    const term = search.trim().toLowerCase();

    return passengers.filter((passenger) => {
      const verification = verifications[passenger.id];
      const status = statusOf(passenger, verification);

      const matchesFilter =
        filter === "all" || filter === status;

      const matchesSearch =
        !term ||
        [
          passenger.fullName,
          passenger.name,
          passenger.email,
          passenger.phone,
          passenger.id,
        ]
          .filter(Boolean)
          .some((value) =>
            String(value).toLowerCase().includes(term)
          );

      return matchesFilter && matchesSearch;
    });
  }, [passengers, verifications, search, filter]);

  function bookingCount(uid: string) {
    return bookings.filter(
      (booking) =>
        booking.passengerId === uid ||
        booking.userId === uid
    ).length;
  }

  async function openPassenger(passenger: Passenger) {
    setSelected(passenger);
    setDocumentUrls({});
    setNotice("");

    const verification = verifications[passenger.id];

    if (!verification) return;

    setLoadingDocuments(true);

    try {
      const user = auth.currentUser;

      if (!user) throw new Error("Admin session expired. Sign in again.");

      const token = await user.getIdToken();

      const response = await fetch(
        `${API}/api/admin/identity/${passenger.id}/images`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Could not load documents.");
      }

      setDocumentUrls(result.images || {});
    } catch (err: unknown) {
      setNotice(
        err instanceof Error ? err.message : "Could not load identity documents."
      );
    } finally {
      setLoadingDocuments(false);
    }
  }

  async function reviewPassenger(
    decision: "verified" | "rejected"
  ) {
    if (!selected) return;

    let reason = "";

    if (decision === "rejected") {
      reason =
        window.prompt(
          "Enter the reason for rejecting this verification:"
        )?.trim() || "";

      if (!reason) {
        setNotice("A rejection reason is required.");
        return;
      }
    } else {
      const confirmed = window.confirm(
        "Approve this passenger's identity verification?"
      );

      if (!confirmed) return;
    }

    setReviewing(true);
    setNotice("");

    try {
      const user = auth.currentUser;

      if (!user) throw new Error("Admin session expired. Sign in again.");

      const token = await user.getIdToken();

      const response = await fetch(
        `${API}/api/admin/identity/${selected.id}/review`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ decision, reason }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Review failed.");
      }

      setNotice(result.message || "Review completed.");

      await loadData(true);

      setSelected(null);
      setDocumentUrls({});
    } catch (err: unknown) {
      setNotice(
        err instanceof Error ? err.message : "Could not complete review."
      );
    } finally {
      setReviewing(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">
              GodSpeed Mobility
            </p>
            <h1 className="mt-1 text-2xl font-black text-[#06152B] md:text-3xl">
              Passenger Management
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Manage passenger accounts and identity verification.
            </p>
          </div>

          <button
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="rounded-xl bg-[#06152B] px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            {refreshing ? "Refreshing..." : "Refresh records"}
          </button>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {notice && (
          <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
            {notice}
          </div>
        )}

        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
          {(
            [
              ["all", "All passengers"],
              ["pending", "Pending"],
              ["verified", "Verified"],
              ["rejected", "Rejected"],
              ["unsubmitted", "Not submitted"],
            ] as [Filter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`rounded-2xl border p-4 text-left transition ${
                filter === key
                  ? "border-blue-600 bg-blue-50"
                  : "border-slate-200 bg-white hover:border-blue-300"
              }`}
            >
              <p className="text-xs font-semibold text-slate-500">
                {label}
              </p>
              <p className="mt-2 text-2xl font-black text-[#06152B]">
                {counts[key]}
              </p>
            </button>
          ))}
        </div>

        <div className="mb-4">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, email, phone or passenger ID..."
            className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-blue-500"
          />
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="font-black text-[#06152B]">
              Passenger records
            </h2>
            <span className="text-xs text-slate-500">
              {filteredPassengers.length} shown
            </span>
          </div>

          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Loading passenger records...
            </div>
          ) : filteredPassengers.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No passengers found.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredPassengers.map((passenger) => {
                const verification = verifications[passenger.id];
                const status = statusOf(passenger, verification);

                return (
                  <div
                    key={passenger.id}
                    className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between"
                  >
                    <div className="min-w-0">
                      <h3 className="font-bold text-[#06152B]">
                        {passenger.fullName ||
                          passenger.name ||
                          "Unnamed passenger"}
                      </h3>

                      <p className="mt-1 break-all text-sm text-slate-500">
                        {passenger.email || "No email"}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        {passenger.phone || "No phone number"} ·{" "}
                        {bookingCount(passenger.id)} booking(s)
                      </p>

                      <p className="mt-1 text-xs text-slate-400">
                        Joined: {dateText(passenger.createdAt)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <Status value={status} />

                      <button
                        onClick={() => openPassenger(passenger)}
                        className="rounded-xl bg-[#06152B] px-4 py-2.5 text-sm font-bold text-white"
                      >
                        View passenger
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {selected && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-3 md:p-6">
            <div className="my-auto max-h-[95vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white shadow-2xl">
              <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white p-5">
                <div>
                  <h2 className="text-lg font-black text-[#06152B]">
                    Passenger details
                  </h2>
                  <p className="text-xs text-slate-500">
                    {selected.id}
                  </p>
                </div>

                <button
                  onClick={() => {
                    setSelected(null);
                    setDocumentUrls({});
                  }}
                  className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold text-slate-700"
                >
                  Close
                </button>
              </div>

              <div className="space-y-6 p-5">
                <section>
                  <h3 className="mb-3 font-black text-[#06152B]">
                    Account information
                  </h3>

                  <div className="grid gap-3 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
                    <p>
                      <span className="text-slate-500">Name:</span>{" "}
                      <strong>
                        {selected.fullName || selected.name || "—"}
                      </strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Email:</span>{" "}
                      <strong>{selected.email || "—"}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Phone:</span>{" "}
                      <strong>{selected.phone || "—"}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Account:</span>{" "}
                      <strong>{selected.accountStatus || "Active"}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Bookings:</span>{" "}
                      <strong>{bookingCount(selected.id)}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Joined:</span>{" "}
                      <strong>{dateText(selected.createdAt)}</strong>
                    </p>
                  </div>
                </section>

                <section>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-black text-[#06152B]">
                      Identity verification
                    </h3>
                    <Status
                      value={statusOf(
                        selected,
                        verifications[selected.id]
                      )}
                    />
                  </div>

                  {!verifications[selected.id] ? (
                    <div className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-500">
                      This passenger has not submitted identity documents.
                    </div>
                  ) : (
                    <>
                      <div className="mb-4 rounded-2xl bg-slate-50 p-4 text-sm">
                        <p>
                          <span className="text-slate-500">
                            Document type:
                          </span>{" "}
                          <strong>
                            {verifications[selected.id].documentType || "—"}
                          </strong>
                        </p>
                        <p className="mt-2">
                          <span className="text-slate-500">
                            Submitted:
                          </span>{" "}
                          <strong>
                            {dateText(
                              verifications[selected.id].submittedAt
                            )}
                          </strong>
                        </p>

                        {verifications[selected.id].rejectionReason && (
                          <p className="mt-2 text-red-700">
                            Rejection reason:{" "}
                            {verifications[selected.id].rejectionReason}
                          </p>
                        )}
                      </div>

                      {loadingDocuments ? (
                        <div className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                          Loading private identity documents...
                        </div>
                      ) : (
                        <div className="grid gap-4 sm:grid-cols-2">
                          {Object.entries(documentUrls).map(
                            ([key, url]) => (
                              <div
                                key={key}
                                className="overflow-hidden rounded-2xl border border-slate-200"
                              >
                                <div className="bg-slate-100 px-3 py-2 text-xs font-bold capitalize text-slate-700">
                                  {key.replace(/([A-Z])/g, " $1")}
                                </div>
                              <a href={url} target="_blank" rel="noreferrer">
  <Image
    src={url}
    alt={key}
    width={900}
    height={600}
    unoptimized
    className="max-h-72 w-full bg-slate-50 object-contain"
  />
</a>
                              
                              </div>
                            )
                          )}
                        </div>
                      )}

                      {!loadingDocuments &&
                        Object.keys(documentUrls).length === 0 && (
                          <p className="text-sm text-amber-700">
                            No document images could be displayed. Check the
                            backend response and Cloudinary access.
                          </p>
                        )}

                      {statusOf(
                        selected,
                        verifications[selected.id]
                      ) === "pending" && (
                        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                          <button
                            disabled={reviewing || loadingDocuments}
                            onClick={() => reviewPassenger("verified")}
                            className="flex-1 rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50"
                          >
                            {reviewing ? "Processing..." : "Approve passenger"}
                          </button>

                          <button
                            disabled={reviewing}
                            onClick={() => reviewPassenger("rejected")}
                            className="flex-1 rounded-xl bg-red-600 px-5 py-3 font-bold text-white disabled:opacity-50"
                          >
                            Reject verification
                          </button>
                        </div>
                      )}

                      {statusOf(
                        selected,
                        verifications[selected.id]
                      ) !== "pending" && (
                        <p className="mt-4 text-xs text-slate-500">
                          This verification has already been reviewed.
                        </p>
                      )}
                    </>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default function PassengersPage() {
  return (
    <AdminGate>
      <PassengersContent />
    </AdminGate>
  );
}
