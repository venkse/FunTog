import type { MessagingService } from "@funtog/contracts";

/**
 * A crew already mid-conversation, so a first visit to the demo isn't an empty room. Fixture data
 * only — nothing here is load-bearing, and callers treat a failure as "no seed", never as a fault.
 */
export async function seedDemoChat(m: MessagingService): Promise<{ groupId: string } | null> {
  try {
    const group = await m.createGroup({
      name: "Friday Crew", avatarEmoji: "🔥", topic: "where are we going?",
      createdBy: { memberId: "ana", displayName: "Ana", avatarEmoji: "🦊" },
      members: [
        { memberId: "bo", displayName: "Bo", avatarEmoji: "🐻" },
        { memberId: "cy", displayName: "Cy", avatarEmoji: "🐙" },
      ],
    });
    const groupId = group.groupId;

    await m.send({ groupId, senderId: "ana", text: "friday. we're actually doing it this time 🔥" });
    const anchor = await m.send({ groupId, senderId: "bo", text: "I'm in. anywhere but the usual place" });
    await m.send({
      groupId, senderId: "cy", text: "found this", replyToId: anchor.messageId,
      attachments: [{
        kind: "link", url: "https://example.com/rooftop", siteName: "example.com",
        title: "The Rooftop, Shoreditch", description: "Small plates, big view, and nobody books after 8.",
      }],
    });

    const poll = await m.send({
      groupId, senderId: "ana", text: "settle it",
      attachments: [{
        kind: "poll", question: "What are we eating?",
        options: [{ optionId: "o1", text: "Tapas" }, { optionId: "o2", text: "Ramen" }, { optionId: "o3", text: "Whatever's closest" }],
      }],
    });
    await m.votePoll(poll.messageId, "bo", ["o1"]);
    await m.votePoll(poll.messageId, "cy", ["o1"]);

    await m.send({
      groupId, senderId: "bo", text: "meet here first?",
      attachments: [{ kind: "location", lat: 51.5246, lon: -0.0757, label: "Shoreditch High St" }],
    });
    await m.send({
      groupId, senderId: "cy", text: "FunTog picked this for us 👇",
      attachments: [{
        kind: "plan",
        plan: {
          id: "p_demo", arc: "small plates, then the roof, then one last drink",
          stops: [
            { time: "19:30", venue: { venueId: "v1", name: "Tapas Bar", area: "Shoreditch" } },
            { time: "21:30", venue: { venueId: "v2", name: "The Rooftop", area: "Shoreditch" } },
            { time: "23:00", venue: { venueId: "v3", name: "Late Bar", area: "Shoreditch" } },
          ],
        },
      }],
    });
    return { groupId };
  } catch {
    return null;   // seeding is a nicety, never a boot requirement
  }
}
