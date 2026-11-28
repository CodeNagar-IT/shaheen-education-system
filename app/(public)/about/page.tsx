export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { school } from "@/lib/school";
import { prisma } from "@/lib/db";
import { Quote } from "lucide-react";

export const metadata: Metadata = { title: "About & Director's Message" };

const LOCAL_FACULTY_FALLBACKS = [
  "/images/campus/faculty-1.svg",
  "/images/campus/faculty-2.svg",
  "/images/campus/faculty-3.svg",
  "/images/campus/faculty-4.svg",
  "/images/campus/faculty-5.svg",
  "/images/campus/faculty-6.svg",
];

function resolveLocalFacultyImage(url: string, index: number): string {
  if (!url || url.startsWith("http://") || url.startsWith("https://")) {
    return LOCAL_FACULTY_FALLBACKS[index % LOCAL_FACULTY_FALLBACKS.length];
  }
  return url;
}

const defaultFaculty = [
  {
    id: "f1",
    name: "Mrs. Farzana Bibi",
    title: "Principal, Main Campus",
    subject: "School Leadership",
    bio: "Twenty years in girls' and co-education leadership with a focus on pastoral care.",
    imageUrl: "/images/campus/faculty-1.svg",
  },
  {
    id: "f2",
    name: "Sir Tahir Mehmood",
    title: "Head of Science",
    subject: "Physics & Chemistry",
    bio: "BISE examiner and mentor for pre-engineering aspirants.",
    imageUrl: "/images/campus/faculty-2.svg",
  },
  {
    id: "f3",
    name: "Ms. Hina Aftab",
    title: "Montessori Directress",
    subject: "Early Years",
    bio: "AMI-oriented practitioner who designed the SES playgroup programme.",
    imageUrl: "/images/campus/faculty-3.svg",
  },
];

export default async function AboutPage() {
  let faculty: Awaited<ReturnType<typeof prisma.faculty.findMany>> = [];
  try {
    faculty = await prisma.faculty.findMany();
  } catch (error) {
    console.warn("Database query skipped for faculty:", error);
  }

  const displayFaculty = faculty.length > 0 ? faculty : defaultFaculty;

  return (
    <div>
      <div className="bg-navy py-16 text-white">
        <div className="mx-auto max-w-7xl px-4">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Our story</p>
          <h1 className="mt-2 font-serif text-4xl md:text-5xl">About Shaheen Education System</h1>
          <p className="mt-4 max-w-2xl text-slate-300">
            Founded in {school.established} at {school.mainBranch.address}. We operate a multi-branch model so every
            future campus inherits the same academic framework, unique branch ID, and independent student register.
          </p>
        </div>
      </div>

      <section className="mx-auto grid max-w-7xl gap-10 px-4 py-16 md:grid-cols-2">
        <div>
          <h2 className="font-serif text-3xl text-navy">Vision</h2>
          <p className="mt-3 leading-relaxed text-slate-600">{school.vision}</p>
          <h2 className="mt-8 font-serif text-3xl text-navy">Mission</h2>
          <p className="mt-3 leading-relaxed text-slate-600">{school.mission}</p>
        </div>
        <div className="rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
          <Quote className="h-8 w-8 text-gold" />
          <h2 className="mt-4 font-serif text-3xl text-navy">Director&apos;s message</h2>
          <p className="mt-4 leading-relaxed text-slate-700">{school.director.message}</p>
          <p className="mt-6 font-semibold text-navy">{school.director.name}</p>
          <p className="text-sm text-royal">{school.director.title}</p>
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="mx-auto max-w-7xl px-4">
          <h2 className="font-serif text-3xl text-navy">Core values</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {school.coreValues.map((v) => (
              <div key={v.title} className="rounded-xl border border-slate-200 p-6">
                <div className="mb-3 h-1 w-12 bg-gold" />
                <h3 className="font-semibold text-navy">{v.title}</h3>
                <p className="mt-2 text-sm text-slate-600">{v.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16">
        <h2 className="font-serif text-3xl text-navy">Faculty showcase</h2>
        <p className="mt-2 text-slate-600">Subject specialists and pastoral leaders of the Main Campus.</p>
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {displayFaculty.map((f, idx) => (
            <article key={f.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={resolveLocalFacultyImage(f.imageUrl, idx)} alt={f.name} className="h-52 w-full object-cover" />
              <div className="p-5">
                <h3 className="font-semibold text-navy">{f.name}</h3>
                <p className="text-sm text-royal">{f.title}</p>
                <p className="mt-1 text-xs uppercase tracking-wide text-slate-500">{f.subject}</p>
                <p className="mt-3 text-sm text-slate-600">{f.bio}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
