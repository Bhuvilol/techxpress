import { useCallback, useState } from 'react';
import { api } from '../../lib/api.js';
import { useApi } from '../../hooks/useApi.js';
import { formatDate } from '../../utils/format.js';
import { Modal } from '../ui/Modal.jsx';
import { IdCardModal } from '../verification/IdCardModal.jsx';

const date = (value) => value ? formatDate(value) : null;
const yesNo = (value) => value ? 'Yes' : 'No';

const ProfileLink = ({ value }) => {
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) return value;
  return <a className="text-txp-teal underline" href={value} target="_blank" rel="noreferrer">{value}</a>;
};

const ProfileSection = ({ title, fields }) => (
  <section className="rounded border border-border-mid bg-bg-surface-2 p-4">
    <h4 className="mb-3 font-cond text-base font-bold uppercase tracking-wider text-txp-yellow">{title}</h4>
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {fields.map(([label, value, wide]) => (
        <div key={label} className={wide ? 'min-w-0 sm:col-span-2' : 'min-w-0'}>
          <dt className="mb-0.5 text-xs font-medium text-text-secondary">{label}</dt>
          <dd className="whitespace-pre-wrap break-words text-sm text-text-primary">{value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  </section>
);

export const ParticipantDetailsModal = ({ participant, onClose }) => {
  const { data, loading, error, refetch } = useApi(
    () => api.get(`/api/students/directory/${encodeURIComponent(participant.id)}`),
    [participant.id],
    { refetchOnFocus: false },
  );
  const [showIdCard, setShowIdCard] = useState(false);
  const closeIdCard = useCallback(() => setShowIdCard(false), []);
  const focusClose = useCallback((button) => button?.focus(), []);
  const student = data?.student;
  const membership = student?.membership;
  const team = membership?.team;

  if (showIdCard && student) {
    return <IdCardModal student={student} basePath="/api/admin/verification" onClose={closeIdCard} />;
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={participant.fullName}
      size="xl"
      footer={<button type="button" className="ghost-button" ref={focusClose} onClick={onClose}>Close</button>}
    >
      {loading && <p role="status" className="text-sm text-text-secondary">Loading participant details…</p>}
      {error && (
        <div role="alert" className="space-y-3 text-sm">
          <p>Couldn’t load participant details. {error.message}</p>
          <button type="button" className="ghost-button" onClick={refetch}>Retry</button>
        </div>
      )}
      {student && !error && (
        <div className="space-y-4">
          {team ? (
            <ProfileSection title="Team" fields={[
              ['Team name', team.name], ['Team ID', team.publicId],
              ['Team leader', team.leader.fullName], ['Participant’s team role', membership.role],
              ['Team status', team.status], ['Members', team.memberCount],
              ['Team domain', team.domain?.name], ['Problem statement', team.problemStatement?.title],
              ['Joined', date(membership.joinedAt)], ['Finalized', date(team.finalizedAt)],
              ['Admin override', yesNo(team.adminOverride)],
            ]} />
          ) : (
            <ProfileSection title="Team" fields={[[ 'Membership', 'No team assigned' ]]} />
          )}
          <ProfileSection title="Registration and contact" fields={[
            ['Full name', student.fullName], ['Participant ID', student.publicId],
            ['Email', student.email], ['Phone', student.phone],
            ['Discord', student.discordId], ['Registration number', student.registrationNo],
            ['Gender', student.gender], ['T-shirt size', student.tshirtSize],
            ['Seat number', student.seatNo], ['Verification status', student.verificationStatus],
            ['Registered', date(student.createdAt)], ['Profile updated', date(student.updatedAt)],
            ['Last login', date(student.lastLoginAt)], ['Credential issued', date(student.passwordIssuedAt)],
            ['College ID card', student.hasIdCard
              ? <button type="button" className="text-txp-teal underline" onClick={() => setShowIdCard(true)}>View ID card</button>
              : 'No ID card uploaded'],
          ]} />
          <ProfileSection title="Academics and preferences" fields={[
            ['College', student.institution?.name], ['Main domain', student.domain?.name],
            ['Track', student.track], ['Degree', student.degree],
            ['Branch', student.branch], ['Year / semester', student.yearSemester],
            ['Preferred domains', student.preferredDomains.join(', ') || null],
            ['Domain expert', yesNo(student.isDomainExpert)],
            ['Preferred team role', student.preferredTeamRole], ['Availability', student.availability],
            ['Looking for', student.lookingFor.join(', ') || null],
            ['Collaboration preference', student.collaborationPreference],
            ['Contribution areas', student.contributionAreas.join(', ') || null, true],
            ['Technical skills', student.technicalSkills, true],
            ['Non-technical skills', student.nonTechnicalSkills, true],
          ]} />
          <ProfileSection title="Experience and links" fields={[
            ['Bio', student.bio, true],
            ['Certifications and achievements', student.certificationsAchievements, true],
            ['Projects and initiatives', student.projectInitiative, true],
            ['Participation experience', student.participationExperience, true],
            ['Achievements', student.achievements, true],
            ['Hackathon experience', student.hackathonExperience, true],
            ...[
              ['LinkedIn', student.linkedinUrl], ['GitHub', student.githubUrl],
              ['Portfolio', student.portfolioUrl], ['Resume', student.resumeDriveLink],
              ['Research publication', student.researchPublicationUrl], ['Profile photo', student.profilePicUrl],
            ].map(([label, value]) => [label, value ? <ProfileLink value={value} /> : null]),
          ]} />
        </div>
      )}
    </Modal>
  );
};
