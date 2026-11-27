import {
  ContributionType,
  MissionCategory,
  MissionDifficulty,
  MissionStatus,
  MissionType,
  PrismaClient,
  ProjectStatus,
} from '@prisma/client';

const prisma = new PrismaClient();

const DEPARTMENTS = [
  {
    slug: 'ENGINEERING',
    name: 'Engineering',
    districtId: 'FORGE',
    description:
      'Builds and maintains the physical infrastructure of the colony: structures, energy, robotics, and construction.',
    accentColor: '#f97316',
    professions: [
      'Systems Engineer',
      'Structural Engineer',
      'Energy Specialist',
      'Robotics Technician',
      'Construction Engineer',
    ],
  },
  {
    slug: 'BIOSCIENCE',
    name: 'Bioscience',
    districtId: 'EDEN',
    description:
      'Manages life support biology: hydroponics, oxygen cycles, genetic preservation, and ecosystem research.',
    accentColor: '#10b981',
    professions: [
      'Biologist',
      'Agricultural Specialist',
      'Life Support Specialist',
      'Ecosystem Researcher',
      'Cryo-Preservation Geneticist',
    ],
  },
  {
    slug: 'RESEARCH',
    name: 'Research',
    districtId: 'AETHER',
    description:
      'Conducts deep space observation, quantum physics experiments, geological surveys, and scientific analysis.',
    accentColor: '#a855f7',
    professions: [
      'Scientist',
      'Astronomer',
      'Research Analyst',
      'Exploration Specialist',
      'Quantum Engineer',
      'Lunar Geologist',
    ],
  },
  {
    slug: 'SECURITY',
    name: 'Security',
    districtId: 'NEXUS',
    description:
      'Ensures colony safety, monitors external threats, manages EVA protocols, and patrols critical zones.',
    accentColor: '#00f0ff',
    professions: [
      'Security Officer',
      'Safety Specialist',
      'Patrol Specialist',
      'EVA Commander',
    ],
  },
  {
    slug: 'COMMUNICATIONS',
    name: 'Communications',
    districtId: 'BEACON',
    description:
      'Operates Earth relay networks, orbital laser uplinks, surface navigation beacons, and telemetry systems.',
    accentColor: '#3b82f6',
    professions: [
      'Communications Operator',
      'Earth Relay Specialist',
      'Transmission Officer',
      'Network Architect',
      'Navigation Engineer',
    ],
  },
  {
    slug: 'CULTURE',
    name: 'Culture',
    districtId: 'HAVEN',
    description:
      'Maintains the social fabric of the colony: civic administration, historical record, healthcare, and community programs.',
    accentColor: '#eab308',
    professions: [
      'Community Coordinator',
      'Colony Historian',
      'Event Organizer',
      'Medical Officer',
      'Habitat Architect',
    ],
  },
];

const ACHIEVEMENTS = [
  // Existing Phase 2/3 slugs (extended with categories & real conditions)
  {
    slug: 'FIRST_ARRIVAL',
    name: 'First Arrival',
    description: 'Registered as one of the very first citizens of the lunar colony.',
    icon: 'Rocket',
    rarity: 'legendary',
    category: 'Founding Citizens',
    conditionType: 'FOUNDING_CITIZEN',
    conditionTarget: 1,
  },
  {
    slug: 'FOUNDING_100',
    name: 'Founding 100',
    description: 'Joined during the founding phase of LUNAR civilization.',
    icon: 'Star',
    rarity: 'epic',
    category: 'Founding Citizens',
    conditionType: 'FOUNDING_CITIZEN',
    conditionTarget: 1,
  },
  {
    slug: 'PIONEER',
    name: 'Pioneer',
    description: 'Among the first 50 citizens to establish permanent residency on the Moon.',
    icon: 'Flag',
    rarity: 'epic',
    category: 'Founding Citizens',
    conditionType: 'FOUNDING_CITIZEN',
    conditionTarget: 1,
  },
  {
    slug: 'COLONY_BUILDER',
    name: 'Colony Builder',
    description: 'Contributed directly to 5 colony infrastructure projects.',
    icon: 'Building2',
    rarity: 'rare',
    category: 'Colony Development',
    conditionType: 'STRUCTURES_CONTRIBUTED',
    conditionTarget: 5,
  },
  {
    slug: 'EXPLORER',
    name: 'Explorer',
    description: 'Completed 10 exploration missions beyond the colony perimeter.',
    icon: 'Compass',
    rarity: 'rare',
    category: 'Exploration',
    conditionType: 'EXPLORATION_MISSIONS',
    conditionTarget: 10,
  },
  {
    slug: 'SCIENTIST',
    name: 'Scientist',
    description: 'Completed a research mission and published lunar findings.',
    icon: 'FlaskConical',
    rarity: 'common',
    category: 'Research',
    conditionType: 'RESEARCH_MISSIONS',
    conditionTarget: 1,
  },
  {
    slug: 'RECRUITER',
    name: 'Recruiter',
    description: 'Supported community operations and helped welcome new colonists.',
    icon: 'Users',
    rarity: 'rare',
    category: 'Community',
    conditionType: 'COMMUNITY_MISSIONS',
    conditionTarget: 3,
  },
  {
    slug: 'VETERAN',
    name: 'Veteran',
    description: 'Reached Level 20 through dedicated colony service and mission mastery.',
    icon: 'Shield',
    rarity: 'epic',
    category: 'Mission Completion',
    conditionType: 'LEVEL_REACHED',
    conditionTarget: 20,
  },
  {
    slug: 'MASTER_EVA',
    name: 'Master EVA',
    description: 'Completed at least 5 missions across lunar districts.',
    icon: 'PersonStanding',
    rarity: 'rare',
    category: 'Exploration',
    conditionType: 'MISSIONS_COMPLETED',
    conditionTarget: 5,
  },
  {
    slug: 'EARTH_TETHER',
    name: 'Earth Tether',
    description: 'Completed 3 Communications missions maintaining Earth-Moon relays.',
    icon: 'Radio',
    rarity: 'legendary',
    category: 'Community',
    conditionType: 'COMMUNICATIONS_MISSIONS',
    conditionTarget: 3,
  },
  {
    slug: 'LIFE_SAVER',
    name: 'Life Saver',
    description: 'Completed 3 Bioscience missions supporting lunar life-support systems.',
    icon: 'HeartPulse',
    rarity: 'epic',
    category: 'Colony Development',
    conditionType: 'BIOSCIENCE_MISSIONS',
    conditionTarget: 3,
  },
  {
    slug: 'GREEN_PIONEER',
    name: 'Green Pioneer',
    description: 'Contributed to an Eden Bioscience development project.',
    icon: 'Leaf',
    rarity: 'epic',
    category: 'Colony Development',
    conditionType: 'STRUCTURES_CONTRIBUTED',
    conditionTarget: 1,
  },
  {
    slug: 'FUSION_SPECIALIST',
    name: 'Fusion Specialist',
    description: 'Completed 3 Engineering missions supporting power and structural systems.',
    icon: 'Zap',
    rarity: 'rare',
    category: 'Engineering',
    conditionType: 'ENGINEERING_MISSIONS',
    conditionTarget: 3,
  },
  {
    slug: 'CIVIC_LEADER',
    name: 'Civic Leader',
    description: 'Appointed to lead a LUNAR colony department.',
    icon: 'Award',
    rarity: 'rare',
    category: 'Leadership',
    conditionType: 'DEPARTMENT_HEAD',
    conditionTarget: 1,
  },
  // Phase 4 additions
  {
    slug: 'FIRST_MISSION',
    name: 'First Mission',
    description: 'Completed your very first official LUNAR colony mission.',
    icon: 'CheckCircle2',
    rarity: 'common',
    category: 'Mission Completion',
    conditionType: 'MISSIONS_COMPLETED',
    conditionTarget: 1,
  },
  {
    slug: 'RESEARCH_PIONEER',
    name: 'Research Pioneer',
    description: 'Completed 10 Research missions for the colony science archive.',
    icon: 'Atom',
    rarity: 'epic',
    category: 'Research',
    conditionType: 'RESEARCH_MISSIONS',
    conditionTarget: 10,
  },
  {
    slug: 'COMMUNITY_PILLAR',
    name: 'Community Pillar',
    description: 'Completed 10 Community missions supporting onboarding and civic initiatives.',
    icon: 'Sparkles',
    rarity: 'epic',
    category: 'Community',
    conditionType: 'COMMUNITY_MISSIONS',
    conditionTarget: 10,
  },
  {
    slug: 'FOUNDING_LEGACY',
    name: 'Founding Legacy',
    description: 'Verified Founding Citizen contributing at least 500 civilization points.',
    icon: 'Crown',
    rarity: 'legendary',
    category: 'Founding Citizens',
    conditionType: 'TOTAL_CONTRIBUTION',
    conditionTarget: 500,
  },
  // Phase 5 additions — Recruitment Achievements
  {
    slug: 'RECRUITMENT_PATHFINDER',
    name: 'Pathfinder',
    description: 'Recruited your first qualified verified citizen into LUNAR.',
    icon: 'Compass',
    rarity: 'common',
    category: 'Recruitment',
    conditionType: 'QUALIFIED_REFERRALS',
    conditionTarget: 1,
  },
  {
    slug: 'RECRUITMENT_RECRUITER',
    name: 'Colony Recruiter',
    description: 'Recruited 3 qualified verified citizens to Selenia Prime.',
    icon: 'Users',
    rarity: 'rare',
    category: 'Recruitment',
    conditionType: 'QUALIFIED_REFERRALS',
    conditionTarget: 3,
  },
  {
    slug: 'RECRUITMENT_AMBASSADOR',
    name: 'Colony Ambassador',
    description: 'Recruited 5 qualified citizens and unlocked the Colony Ambassador rank.',
    icon: 'Award',
    rarity: 'rare',
    category: 'Recruitment',
    conditionType: 'QUALIFIED_REFERRALS',
    conditionTarget: 5,
  },
  {
    slug: 'RECRUITMENT_PIONEER',
    name: 'Recruitment Pioneer',
    description: 'Expanded lunar civilization by bringing in 10 qualified citizens.',
    icon: 'Rocket',
    rarity: 'epic',
    category: 'Recruitment',
    conditionType: 'QUALIFIED_REFERRALS',
    conditionTarget: 10,
  },
  {
    slug: 'RECRUITMENT_BUILDER',
    name: 'Civilization Builder',
    description: 'Recruited 25 qualified verified citizens across lunar districts.',
    icon: 'Building2',
    rarity: 'epic',
    category: 'Recruitment',
    conditionType: 'QUALIFIED_REFERRALS',
    conditionTarget: 25,
  },
  {
    slug: 'RECRUITMENT_FOUNDER',
    name: 'Legendary Founder',
    description: 'Recruited 50 qualified citizens into the LUNAR civilization.',
    icon: 'Crown',
    rarity: 'legendary',
    category: 'Recruitment',
    conditionType: 'QUALIFIED_REFERRALS',
    conditionTarget: 50,
  },
  {
    slug: 'RECRUITMENT_DIVERSE',
    name: 'Multi-Department Envoy',
    description: 'Recruited qualified citizens who enlisted into at least 3 different colony departments.',
    icon: 'Globe2',
    rarity: 'epic',
    category: 'Recruitment',
    conditionType: 'RECRUITMENT_DEPARTMENTS',
    conditionTarget: 3,
  },
];

const DISTRICTS_INITIAL = [
  { districtId: 'NEXUS', name: 'NEXUS' },
  { districtId: 'FORGE', name: 'FORGE' },
  { districtId: 'EDEN', name: 'EDEN' },
  { districtId: 'AETHER', name: 'AETHER' },
  { districtId: 'BEACON', name: 'BEACON' },
  { districtId: 'HAVEN', name: 'HAVEN' },
];

async function main() {
  await prisma.citizenSequence.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, lastValue: 0 },
  });

  await prisma.missionSequence.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, lastValue: 0 },
  });

  await prisma.civilizationProgress.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      stage: 1,
      stageName: 'INITIAL SETTLEMENT',
      developmentScore: 0,
      totalContribution: 0,
      completedProjects: 0,
      completedMissions: 0,
    },
  });

  for (const dist of DISTRICTS_INITIAL) {
    await prisma.districtDevelopment.upsert({
      where: { districtId: dist.districtId },
      update: {},
      create: {
        districtId: dist.districtId,
        name: dist.name,
        developmentLevel: 1,
        totalContribution: 0,
        completedProjectsCount: 0,
        activeProjectsCount: 1,
        infrastructureScore: 100,
        statusLabel: 'Nominal Baseline',
      },
    });
  }

  const departmentBySlug = new Map<string, string>();
  for (const dept of DEPARTMENTS) {
    const row = await prisma.department.upsert({
      where: { slug: dept.slug },
      update: {
        name: dept.name,
        description: dept.description,
        districtId: dept.districtId,
        accentColor: dept.accentColor,
        professions: dept.professions,
      },
      create: dept,
    });
    departmentBySlug.set(dept.slug, row.id);
  }

  for (const ach of ACHIEVEMENTS) {
    await prisma.achievement.upsert({
      where: { slug: ach.slug },
      update: {
        name: ach.name,
        description: ach.description,
        icon: ach.icon,
        rarity: ach.rarity,
        category: ach.category,
        conditionType: ach.conditionType,
        conditionTarget: ach.conditionTarget,
      },
      create: ach,
    });
  }

  // Seed initial Colony Projects across all 6 districts (idempotent by projectCode)
  const SEED_PROJECTS = [
    {
      projectCode: 'PRJ-FORGE-01',
      title: 'Solar Infrastructure Expansion',
      description:
        'Deploy high-efficiency perovskite solar wings and HV conduits across Forge Ridge to boost grid reserve capacity.',
      districtId: 'FORGE',
      buildingId: 'forge-fusion-reactor',
      departmentSlug: 'ENGINEERING',
      contributionType: ContributionType.ENERGY,
      status: ProjectStatus.ACTIVE,
      requiredContribution: 15000,
      xpRewardPool: 450,
      ccRewardPool: 250,
      developmentBoost: 2,
      visualStateLabel: 'Array Foundations Laid',
    },
    {
      projectCode: 'PRJ-EDEN-01',
      title: 'Eden Agricultural Expansion',
      description:
        'Expand closed-loop vertical hydroponics bays and algae O2 scrubbers to support rising citizen population.',
      districtId: 'EDEN',
      buildingId: 'eden-hydroponics-west',
      departmentSlug: 'BIOSCIENCE',
      contributionType: ContributionType.AGRICULTURE,
      status: ProjectStatus.ACTIVE,
      requiredContribution: 12000,
      xpRewardPool: 400,
      ccRewardPool: 220,
      developmentBoost: 2,
      visualStateLabel: 'Hydroponic Racks Assembling',
    },
    {
      projectCode: 'PRJ-AETHER-01',
      title: 'Advanced Research Laboratory',
      description:
        'Calibrate cryogenic far-side interferometers and expand Aether quantum compute chambers.',
      districtId: 'AETHER',
      buildingId: 'aether-quantum-lab',
      departmentSlug: 'RESEARCH',
      contributionType: ContributionType.RESEARCH,
      status: ProjectStatus.ACTIVE,
      requiredContribution: 14000,
      xpRewardPool: 450,
      ccRewardPool: 240,
      developmentBoost: 2,
      visualStateLabel: 'Optics Array Under Calibration',
    },
    {
      projectCode: 'PRJ-NEXUS-01',
      title: 'Nexus Security & Airlock Mesh',
      description:
        'Upgrade perimeter seismic sensors and dual-seal orbital transit airlocks across Nexus Core.',
      districtId: 'NEXUS',
      buildingId: 'nexus-core',
      departmentSlug: 'SECURITY',
      contributionType: ContributionType.SECURITY,
      status: ProjectStatus.ACTIVE,
      requiredContribution: 10000,
      xpRewardPool: 350,
      ccRewardPool: 200,
      developmentBoost: 2,
      visualStateLabel: 'Perimeter Mesh Active',
    },
    {
      projectCode: 'PRJ-BEACON-01',
      title: 'Earth Communications Upgrade',
      description:
        'Install redundant optical laser transceivers at Beacon Main Dish for uninterrupted Earth-Moon telemetry.',
      districtId: 'BEACON',
      buildingId: 'beacon-main-dish',
      departmentSlug: 'COMMUNICATIONS',
      contributionType: ContributionType.COMMUNICATIONS,
      status: ProjectStatus.ACTIVE,
      requiredContribution: 11000,
      xpRewardPool: 380,
      ccRewardPool: 210,
      developmentBoost: 2,
      visualStateLabel: 'Laser Transceiver Alignment',
    },
    {
      projectCode: 'PRJ-HAVEN-01',
      title: 'Community Habitat Expansion',
      description:
        'Construct radiation-shielded residential wings, commons domes, and civic archives in Haven.',
      districtId: 'HAVEN',
      buildingId: 'haven-hab-ring-a',
      departmentSlug: 'CULTURE',
      contributionType: ContributionType.COMMUNITY,
      status: ProjectStatus.ACTIVE,
      requiredContribution: 12000,
      xpRewardPool: 400,
      ccRewardPool: 220,
      developmentBoost: 2,
      visualStateLabel: 'Habitat Ring Framing',
    },
  ];

  for (const proj of SEED_PROJECTS) {
    const departmentId = departmentBySlug.get(proj.departmentSlug);
    if (!departmentId) continue;

    await prisma.colonyProject.upsert({
      where: { projectCode: proj.projectCode },
      update: {},
      create: {
        projectCode: proj.projectCode,
        title: proj.title,
        description: proj.description,
        districtId: proj.districtId,
        buildingId: proj.buildingId,
        departmentId,
        contributionType: proj.contributionType,
        status: proj.status,
        requiredContribution: proj.requiredContribution,
        xpRewardPool: proj.xpRewardPool,
        ccRewardPool: proj.ccRewardPool,
        developmentBoost: proj.developmentBoost,
        visualStateLabel: proj.visualStateLabel,
      },
    });
  }

  // Seed initial Missions covering all 7 categories (Individual, Collaborative, Upcoming)
  const now = new Date();
  const in14Days = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const in2Days = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);

  const SEED_MISSIONS = [
    {
      missionCode: 'MSN-0001',
      title: 'Solar Array Inspection',
      description:
        'Inspect three primary photovoltaic and fusion conduit checkpoints around Forge District to prevent thermal micro-cracking.',
      category: MissionCategory.ENGINEERING,
      missionType: MissionType.INDIVIDUAL,
      difficulty: MissionDifficulty.MEDIUM,
      status: MissionStatus.AVAILABLE,
      departmentSlug: 'ENGINEERING',
      districtId: 'FORGE',
      buildingId: 'forge-fusion-reactor',
      xpReward: 150,
      ccReward: 75,
      requiredContribution: 0,
      maxParticipants: null,
      requiresReview: false,
      startsAt: now,
      expiresAt: in30Days,
      objectives: [
        { title: 'Verify Reactor North Array Voltage', description: 'Confirm nominal bus output >= 480 kV.' },
        { title: 'Inspect Dust Electrostatic Shields', description: 'Log regolith accumulation readings.' },
        { title: 'Transmit Diagnostic Telemetry', description: 'Upload final engineering log to Forge Core.' },
      ],
    },
    {
      missionCode: 'MSN-0002',
      title: 'Crater Rim Regolith Survey',
      description:
        'Conduct a perimeter EVA sweep along Aether Ridge, document unmapped basalt outcrops, and record micro-meteorite anomalies.',
      category: MissionCategory.EXPLORATION,
      missionType: MissionType.INDIVIDUAL,
      difficulty: MissionDifficulty.EASY,
      status: MissionStatus.AVAILABLE,
      departmentSlug: null, // open to all departments
      districtId: 'AETHER',
      buildingId: 'aether-seismic-post',
      xpReward: 50,
      ccReward: 25,
      requiredContribution: 0,
      maxParticipants: null,
      requiresReview: false,
      startsAt: now,
      expiresAt: in30Days,
      objectives: [
        { title: 'Calibrate EVA Surface Beacon', description: 'Sync personal transponder with Aether Seismic Post.' },
        { title: 'Capture Terrain Bearing Telemetry', description: 'Record 3 geological sample coordinates.' },
      ],
    },
    {
      missionCode: 'MSN-0003',
      title: 'Expand the Eden Greenhouse',
      description:
        'Collaborative multi-citizen engineering & bioscience initiative to reach 10,000 development points on Eden Hydroponics West.',
      category: MissionCategory.BIOSCIENCE,
      missionType: MissionType.COLLABORATIVE,
      difficulty: MissionDifficulty.HARD,
      status: MissionStatus.AVAILABLE,
      departmentSlug: null,
      districtId: 'EDEN',
      buildingId: 'eden-hydroponics-west',
      xpReward: 300,
      ccReward: 150,
      requiredContribution: 10000,
      maxParticipants: 25,
      requiresReview: false,
      startsAt: now,
      expiresAt: in30Days,
      objectives: [
        { title: 'Assemble Nutrient Manifold Units', description: 'Stage modular piping at Eden West.' },
        { title: 'Contribute Collective Build Effort', description: 'Contribute development batches toward 10,000 target.' },
      ],
    },
    {
      missionCode: 'MSN-0004',
      title: 'Deep-Space Cryo-Optics Calibration',
      description:
        'Perform sub-millimeter laser interferometer calibration inside Aether Quantum Lab and upload spectrum signatures.',
      category: MissionCategory.RESEARCH,
      missionType: MissionType.INDIVIDUAL,
      difficulty: MissionDifficulty.HARD,
      status: MissionStatus.AVAILABLE,
      departmentSlug: 'RESEARCH',
      districtId: 'AETHER',
      buildingId: 'aether-optics-dome',
      xpReward: 300,
      ccReward: 150,
      requiredContribution: 0,
      maxParticipants: 15,
      requiresReview: false,
      startsAt: now,
      expiresAt: in14Days,
      objectives: [
        { title: 'Cool Mirror Array to 4.2K', description: 'Verify cryo-reservoir pressure stability.' },
        { title: 'Lock Reference Quasar Baseline', description: 'Achieve <0.02 arcsec tracking drift.' },
        { title: 'Archive Dataset to Colony DB', description: 'Commit telemetry packet to science index.' },
      ],
    },
    {
      missionCode: 'MSN-0005',
      title: 'Nexus Perimeter Seal Patrol',
      description:
        'Execute a full security and pressure audit across Nexus Transit Hub and Atmos Dome bulkheads.',
      category: MissionCategory.SECURITY,
      missionType: MissionType.INDIVIDUAL,
      difficulty: MissionDifficulty.MEDIUM,
      status: MissionStatus.AVAILABLE,
      departmentSlug: 'SECURITY',
      districtId: 'NEXUS',
      buildingId: 'nexus-transit-hub',
      xpReward: 150,
      ccReward: 75,
      requiredContribution: 0,
      maxParticipants: 20,
      requiresReview: false,
      startsAt: now,
      expiresAt: in14Days,
      objectives: [
        { title: 'Audit Bulkhead Seal Delta-1', description: 'Confirm zero micro-leakage across transit lock.' },
        { title: 'Verify Emergency Oxygen Lockers', description: 'Confirm 100% readiness across all 4 bays.' },
      ],
    },
    {
      missionCode: 'MSN-0006',
      title: 'Earth-Moon Relay Synchronization',
      description:
        'Tune Beacon Main Dish carrier frequency and verify redundant Lagrange relay telemetry handoffs.',
      category: MissionCategory.COMMUNICATIONS,
      missionType: MissionType.INDIVIDUAL,
      difficulty: MissionDifficulty.MEDIUM,
      status: MissionStatus.AVAILABLE,
      departmentSlug: null,
      districtId: 'BEACON',
      buildingId: 'beacon-main-dish',
      xpReward: 150,
      ccReward: 75,
      requiredContribution: 0,
      maxParticipants: null,
      requiresReview: false,
      startsAt: now,
      expiresAt: in14Days,
      objectives: [
        { title: 'Align Ka-Band Gimbal', description: 'Lock signal-to-noise ratio above 28 dB.' },
        { title: 'Verify Redundant Laser Buffer', description: 'Run 60-second zero-packet-loss check.' },
      ],
    },
    {
      missionCode: 'MSN-0007',
      title: 'Pioneer Onboarding & Habitat Welcome',
      description:
        'Support newly arriving colonists in Haven Civic Center, audit orientation kiosks, and coordinate community supply kits.',
      category: MissionCategory.COMMUNITY,
      missionType: MissionType.INDIVIDUAL,
      difficulty: MissionDifficulty.EASY,
      status: MissionStatus.AVAILABLE,
      departmentSlug: null,
      districtId: 'HAVEN',
      buildingId: 'haven-civic-center',
      xpReward: 50,
      ccReward: 25,
      requiredContribution: 0,
      maxParticipants: null,
      requiresReview: false,
      startsAt: now,
      expiresAt: in30Days,
      objectives: [
        { title: 'Prepare Haven Arrival Packets', description: 'Verify EVA guide and habitat map availability.' },
        { title: 'Log Community Support Shift', description: 'Record welcome briefing completion.' },
      ],
    },
    {
      missionCode: 'MSN-0008',
      title: 'Deep Regolith Core Extraction (Elite)',
      description:
        'Scheduled upcoming expedition to extract Helium-3 rich regolith samples from the far-side Forge trench.',
      category: MissionCategory.EXPLORATION,
      missionType: MissionType.COLLABORATIVE,
      difficulty: MissionDifficulty.ELITE,
      status: MissionStatus.UPCOMING,
      departmentSlug: null,
      districtId: 'FORGE',
      buildingId: 'forge-smelter-alpha',
      xpReward: 600,
      ccReward: 300,
      requiredContribution: 5000,
      maxParticipants: 12,
      requiresReview: false,
      startsAt: in2Days,
      expiresAt: in30Days,
      objectives: [
        { title: 'Deploy Autonomous Core Rig', description: 'Position deep-drill assembly at Sector 4.' },
        { title: 'Deliver Collective Sample Yield', description: 'Reach 5,000 points of validated ore analysis.' },
      ],
    },
    // Phase 5 Recruitment Missions (auto-tracked from genuine referral events)
    {
      missionCode: 'MSN-0009',
      title: 'First Off-World Recruit',
      description:
        'Share your personal LUNAR invitation link and bring your first verified, enlisted citizen into Selenia Prime.',
      category: MissionCategory.COMMUNITY,
      missionType: MissionType.INDIVIDUAL,
      difficulty: MissionDifficulty.EASY,
      status: MissionStatus.AVAILABLE,
      departmentSlug: null,
      districtId: 'HAVEN',
      buildingId: 'haven-civic-forum',
      xpReward: 100,
      ccReward: 50,
      requiredContribution: 0,
      maxParticipants: null,
      requiresReview: false,
      startsAt: now,
      expiresAt: in30Days,
      objectives: [
        {
          title: 'Recruit 1 qualified verified citizen',
          description: 'Automatically completes once an invited prospect verifies and claims citizenship.',
          objectiveType: 'RECRUITMENT_QUALIFIED',
          targetCount: 1,
        },
      ],
    },
    {
      missionCode: 'MSN-0010',
      title: 'Tri-Citizen Expansion Wave',
      description:
        'Grow the lunar population by recruiting three verified colonists using your recruitment command uplink.',
      category: MissionCategory.COMMUNITY,
      missionType: MissionType.INDIVIDUAL,
      difficulty: MissionDifficulty.MEDIUM,
      status: MissionStatus.AVAILABLE,
      departmentSlug: null,
      districtId: 'HAVEN',
      buildingId: 'haven-civic-forum',
      xpReward: 250,
      ccReward: 125,
      requiredContribution: 0,
      maxParticipants: null,
      requiresReview: false,
      startsAt: now,
      expiresAt: in30Days,
      objectives: [
        {
          title: 'Have 3 invited prospects pass verification',
          description: 'Tracks referred users who verify email & eligibility.',
          objectiveType: 'RECRUITMENT_VERIFIED',
          targetCount: 3,
        },
        {
          title: 'Recruit 3 qualified citizens',
          description: 'All 3 recruits must complete enlistment into Selenia Prime.',
          objectiveType: 'RECRUITMENT_QUALIFIED',
          targetCount: 3,
        },
      ],
    },
    {
      missionCode: 'MSN-0011',
      title: 'Cross-Department Coalition',
      description:
        'Strengthen colony resilience by recruiting qualified citizens who enlist across at least three distinct departments.',
      category: MissionCategory.COMMUNITY,
      missionType: MissionType.INDIVIDUAL,
      difficulty: MissionDifficulty.HARD,
      status: MissionStatus.AVAILABLE,
      departmentSlug: null,
      districtId: 'NEXUS',
      buildingId: 'nexus-command-tower',
      xpReward: 350,
      ccReward: 175,
      requiredContribution: 0,
      maxParticipants: null,
      requiresReview: false,
      startsAt: now,
      expiresAt: in30Days,
      objectives: [
        {
          title: 'Recruit citizens into 3 distinct departments',
          description: 'Automatically tracks unique departments joined by your qualified recruits.',
          objectiveType: 'RECRUITMENT_DEPARTMENTS',
          targetCount: 3,
        },
      ],
    },
    {
      missionCode: 'MSN-0012',
      title: 'Onboarding Vanguard',
      description:
        'Guide five newly invited citizens through full onboarding and into the 3D Moon World.',
      category: MissionCategory.COMMUNITY,
      missionType: MissionType.INDIVIDUAL,
      difficulty: MissionDifficulty.HARD,
      status: MissionStatus.AVAILABLE,
      departmentSlug: null,
      districtId: 'HAVEN',
      buildingId: 'haven-hab-ring-a',
      xpReward: 400,
      ccReward: 200,
      requiredContribution: 0,
      maxParticipants: null,
      requiresReview: false,
      startsAt: now,
      expiresAt: in30Days,
      objectives: [
        {
          title: 'Onboard 5 qualified citizens',
          description: 'Updates automatically as your 5th invited recruit enters the colony.',
          objectiveType: 'RECRUITMENT_ONBOARDED',
          targetCount: 5,
        },
      ],
    },
  ];

  let maxMissionNum = 0;
  for (const m of SEED_MISSIONS) {
    const num = Number(m.missionCode.replace('MSN-', '')) || 0;
    if (num > maxMissionNum) maxMissionNum = num;

    const departmentId = m.departmentSlug ? (departmentBySlug.get(m.departmentSlug) ?? null) : null;
    const existing = await prisma.mission.findUnique({ where: { missionCode: m.missionCode } });
    if (!existing) {
      await prisma.mission.create({
        data: {
          missionCode: m.missionCode,
          title: m.title,
          description: m.description,
          category: m.category,
          missionType: m.missionType,
          difficulty: m.difficulty,
          status: m.status,
          departmentId,
          districtId: m.districtId,
          buildingId: m.buildingId,
          xpReward: m.xpReward,
          ccReward: m.ccReward,
          requiredContribution: m.requiredContribution,
          maxParticipants: m.maxParticipants,
          requiresReview: m.requiresReview,
          startsAt: m.startsAt,
          expiresAt: m.expiresAt,
          objectives: {
            create: m.objectives.map((obj, idx) => ({
              sortOrder: idx + 1,
              title: obj.title,
              description: obj.description,
              objectiveType:
                'objectiveType' in obj && typeof obj.objectiveType === 'string'
                  ? obj.objectiveType
                  : 'ACTION',
              targetCount:
                'targetCount' in obj && typeof obj.targetCount === 'number'
                  ? obj.targetCount
                  : 1,
            })),
          },
        },
      });
    }
  }

  // Ensure MissionSequence starts at least at seeded count
  const seqRow = await prisma.missionSequence.findUnique({ where: { id: 1 } });
  if (!seqRow || seqRow.lastValue < maxMissionNum) {
    await prisma.missionSequence.upsert({
      where: { id: 1 },
      update: { lastValue: maxMissionNum },
      create: { id: 1, lastValue: maxMissionNum },
    });
  }

  // Backfill unique referralCode for any existing citizens without one
  const citizensWithoutCode = await prisma.citizen.findMany({
    where: { referralCode: null },
    select: { id: true, username: true },
  });
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (const c of citizensWithoutCode) {
    const prefix = c.username.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(3, 'L');
    for (let attempt = 0; attempt < 8; attempt++) {
      let suffix = '';
      for (let i = 0; i < 4; i++) {
        suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
      }
      const code = `${prefix}${suffix}`;
      const taken = await prisma.citizen.findUnique({ where: { referralCode: code }, select: { id: true } });
      if (!taken) {
        await prisma.citizen.update({ where: { id: c.id }, data: { referralCode: code } });
        break;
      }
    }
  }

  console.log(
    `Seeded CitizenSequence, MissionSequence(${maxMissionNum}), ${DEPARTMENTS.length} departments, ${ACHIEVEMENTS.length} achievements, ${DISTRICTS_INITIAL.length} districts, ${SEED_PROJECTS.length} projects, and ${SEED_MISSIONS.length} missions.`
  );
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
