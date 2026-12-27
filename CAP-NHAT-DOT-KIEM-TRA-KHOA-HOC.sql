-- Isolated course examinations; bank answer metadata from checked-in 600-question data.
create schema if not exists course_exam;
revoke all on schema course_exam from public, anon, authenticated;
create table course_exam.bank (
 id integer primary key, answer integer not null, options integer not null,
 critical boolean not null, motorcycle boolean not null, moto_critical boolean not null,
 check(answer between 1 and options)
);
insert into course_exam.bank values
(1,2,3,false,true,false),
(2,2,3,false,true,false),
(3,1,3,false,true,false),
(4,2,3,false,true,false),
(5,2,4,false,true,false),
(6,1,3,false,true,false),
(7,1,3,false,true,false),
(8,2,2,false,true,false),
(9,1,3,false,true,false),
(10,3,3,false,true,false),
(11,3,3,false,true,false),
(12,3,3,false,true,false),
(13,2,3,false,true,false),
(14,2,3,false,false,false),
(15,2,2,false,false,false),
(16,1,2,false,false,false),
(17,1,2,false,false,false),
(18,1,3,false,false,false),
(19,2,3,true,true,true),
(20,3,3,true,true,true),
(21,3,3,true,true,true),
(22,2,2,true,true,true),
(23,3,3,true,false,false),
(24,1,3,true,true,true),
(25,3,3,true,false,false),
(26,1,3,true,true,true),
(27,4,4,true,true,true),
(28,3,3,true,true,true),
(29,2,2,false,true,false),
(30,3,3,true,true,true),
(31,2,3,false,true,false),
(32,3,3,true,true,false),
(33,3,3,false,true,false),
(34,2,3,true,true,false),
(35,4,4,true,true,false),
(36,4,4,false,true,false),
(37,3,4,false,true,false),
(38,1,3,false,true,false),
(39,2,3,false,true,false),
(40,1,3,false,true,false),
(41,3,3,false,true,false),
(42,1,2,false,false,false),
(43,2,3,false,true,false),
(44,2,3,false,true,false),
(45,3,4,false,true,false),
(46,1,2,false,true,false),
(47,2,3,true,true,true),
(48,3,3,true,true,true),
(49,2,3,false,true,false),
(50,1,3,false,false,false),
(51,3,3,false,true,false),
(52,1,2,true,true,true),
(53,1,3,true,true,true),
(54,3,3,false,true,false),
(55,1,3,true,false,false),
(56,4,4,false,true,false),
(57,2,3,false,true,false),
(58,4,4,true,false,false),
(59,3,3,false,true,false),
(60,1,4,false,false,false),
(61,3,4,false,false,false),
(62,2,3,false,false,false),
(63,4,4,true,true,true),
(64,1,2,true,true,true),
(65,1,4,true,true,true),
(66,4,4,true,true,false),
(67,4,4,true,true,false),
(68,1,3,true,true,true),
(69,1,3,false,true,false),
(70,4,4,true,true,true),
(71,3,3,true,true,true),
(72,2,3,true,true,true),
(73,3,4,true,true,false),
(74,2,3,true,true,false),
(75,4,4,false,true,false),
(76,1,3,false,true,false),
(77,2,3,false,true,false),
(78,2,3,false,false,false),
(79,2,3,false,false,false),
(80,3,3,false,true,false),
(81,2,3,false,true,false),
(82,1,3,false,false,false),
(83,1,3,false,false,false),
(84,2,3,false,false,false),
(85,3,3,true,false,false),
(86,3,3,true,false,false),
(87,1,3,true,true,false),
(88,4,4,true,true,false),
(89,2,3,true,false,false),
(90,1,3,true,true,false),
(91,3,3,true,true,false),
(92,2,3,true,true,false),
(93,1,3,true,true,false),
(94,2,3,false,true,false),
(95,4,4,false,false,false),
(96,1,3,false,true,false),
(97,3,3,true,true,false),
(98,1,4,true,true,false),
(99,1,3,false,true,false),
(100,3,3,false,true,false),
(101,1,3,false,false,false),
(102,4,4,true,true,false),
(103,1,3,false,true,false),
(104,3,3,false,false,false),
(105,1,3,false,false,false),
(106,2,3,false,false,false),
(107,4,4,false,true,false),
(108,1,3,false,false,false),
(109,1,3,false,true,false),
(110,1,3,false,true,false),
(111,1,3,false,true,false),
(112,2,3,false,false,false),
(113,3,3,false,false,false),
(114,3,3,false,false,false),
(115,3,3,false,false,false),
(116,2,2,false,false,false),
(117,4,4,true,false,false),
(118,1,3,false,false,false),
(119,3,3,false,true,false),
(120,3,4,false,false,false),
(121,3,3,false,false,false),
(122,2,3,false,false,false),
(123,2,4,false,true,false),
(124,2,3,false,true,false),
(125,1,3,false,true,false),
(126,3,3,false,true,false),
(127,3,3,false,false,false),
(128,2,3,false,false,false),
(129,3,3,false,false,false),
(130,2,3,false,false,false),
(131,3,3,false,false,false),
(132,4,4,false,false,false),
(133,2,3,false,false,false),
(134,1,3,false,false,false),
(135,1,3,false,false,false),
(136,1,3,false,false,false),
(137,1,3,false,true,false),
(138,4,4,false,true,false),
(139,4,4,false,false,false),
(140,2,2,false,true,false),
(141,2,3,false,true,false),
(142,1,2,false,true,false),
(143,3,3,false,false,false),
(144,2,3,false,false,false),
(145,1,3,false,true,false),
(146,2,3,false,true,false),
(147,1,3,false,false,false),
(148,1,3,false,false,false),
(149,1,3,false,false,false),
(150,2,4,false,false,false),
(151,3,4,false,true,false),
(152,4,4,false,false,false),
(153,1,3,false,false,false),
(154,2,4,false,false,false),
(155,3,4,false,true,false),
(156,4,4,false,false,false),
(157,3,3,false,false,false),
(158,3,3,false,false,false),
(159,3,3,false,false,false),
(160,1,3,false,false,false),
(161,1,3,false,false,false),
(162,3,3,false,false,false),
(163,1,4,true,true,false),
(164,1,3,false,false,false),
(165,4,4,true,false,false),
(166,3,3,false,false,false),
(167,2,2,true,true,false),
(168,1,2,false,false,false),
(169,4,4,false,false,false),
(170,3,4,false,false,false),
(171,1,4,false,false,false),
(172,3,4,false,false,false),
(173,4,4,false,false,false),
(174,4,4,false,false,false),
(175,4,4,false,false,false),
(176,1,2,false,false,false),
(177,4,4,false,false,false),
(178,3,3,false,true,false),
(179,1,2,false,false,false),
(180,3,3,false,false,false),
(181,1,3,false,false,false),
(182,1,4,false,true,false),
(183,3,3,false,false,false),
(184,3,3,false,false,false),
(185,3,3,false,true,false),
(186,2,3,false,false,false),
(187,1,2,false,true,false),
(188,2,2,false,false,false),
(189,1,2,false,true,false),
(190,2,2,false,false,false),
(191,1,3,false,true,false),
(192,1,3,false,true,false),
(193,1,4,false,true,false),
(194,4,4,false,true,false),
(195,1,2,false,true,false),
(196,1,2,false,false,false),
(197,3,3,true,false,false),
(198,1,4,true,false,false),
(199,2,4,false,false,false),
(200,3,3,false,true,false),
(201,1,2,false,false,false),
(202,4,4,false,false,false),
(203,3,3,false,false,false),
(204,1,4,false,false,false),
(205,4,4,false,false,false),
(206,1,3,true,true,false),
(207,1,2,false,false,false),
(208,2,3,false,false,false),
(209,2,2,false,false,false),
(210,1,2,false,false,false),
(211,1,3,false,false,false),
(212,2,2,false,false,false),
(213,2,3,false,false,false),
(214,1,3,false,false,false),
(215,1,2,true,true,false),
(216,2,3,false,false,false),
(217,1,2,false,false,false),
(218,3,3,false,false,false),
(219,3,3,false,true,false),
(220,4,4,false,false,false),
(221,1,2,false,false,false),
(222,2,2,false,false,false),
(223,2,3,false,false,false),
(224,3,3,false,false,false),
(225,1,3,false,false,false),
(226,2,2,true,false,false),
(227,1,3,false,false,false),
(228,4,4,false,false,false),
(229,1,4,false,false,false),
(230,3,4,false,false,false),
(231,4,4,false,false,false),
(232,2,3,false,true,false),
(233,3,3,false,true,false),
(234,1,3,true,false,false),
(235,3,3,false,false,false),
(236,2,3,false,false,false),
(237,1,3,false,false,false),
(238,1,3,false,false,false),
(239,1,3,false,false,false),
(240,2,3,false,true,false),
(241,1,3,false,true,false),
(242,3,3,false,true,false),
(243,1,3,false,false,false),
(244,1,3,false,false,false),
(245,1,3,true,false,false),
(246,1,3,true,false,false),
(247,3,3,false,false,false),
(248,1,3,false,false,false),
(249,1,2,false,false,false),
(250,1,3,false,false,false),
(251,4,4,false,false,false),
(252,1,2,true,false,false),
(253,1,3,true,false,false),
(254,2,3,true,true,false),
(255,3,3,true,true,false),
(256,1,2,false,false,false),
(257,4,4,false,true,false),
(258,4,4,false,true,false),
(259,3,4,false,true,false),
(260,3,4,true,true,false),
(261,4,4,false,true,false),
(262,4,4,false,false,false),
(263,4,4,false,false,false),
(264,3,3,false,false,false),
(265,3,3,false,false,false),
(266,2,3,false,false,false),
(267,4,4,false,false,false),
(268,1,2,false,false,false),
(269,3,3,false,false,false),
(270,3,3,false,false,false),
(271,3,3,false,false,false),
(272,1,3,false,false,false),
(273,3,3,false,false,false),
(274,1,3,false,false,false),
(275,2,2,false,false,false),
(276,1,3,false,false,false),
(277,3,3,false,false,false),
(278,2,3,false,false,false),
(279,1,3,false,false,false),
(280,1,3,false,false,false),
(281,2,3,false,false,false),
(282,3,3,false,false,false),
(283,3,3,false,false,false),
(284,1,3,false,false,false),
(285,3,3,false,false,false),
(286,1,4,false,false,false),
(287,4,4,false,false,false),
(288,2,4,false,false,false),
(289,1,4,false,false,false),
(290,1,3,false,false,false),
(291,4,4,false,false,false),
(292,1,4,false,false,false),
(293,2,2,false,false,false),
(294,4,4,false,false,false),
(295,4,4,false,false,false),
(296,1,4,false,false,false),
(297,3,4,false,false,false),
(298,2,3,false,false,false),
(299,3,4,false,false,false),
(300,3,4,false,false,false),
(301,1,4,false,false,false),
(302,4,4,false,false,false),
(303,2,4,false,true,false),
(304,1,3,false,true,false),
(305,3,3,false,true,false),
(306,1,3,false,true,false),
(307,3,4,false,true,false),
(308,3,4,false,false,false),
(309,2,3,false,false,false),
(310,4,4,false,false,false),
(311,3,3,false,false,false),
(312,2,2,false,false,false),
(313,2,4,false,true,false),
(314,1,3,false,true,false),
(315,2,3,false,true,false),
(316,3,3,false,false,false),
(317,1,4,false,true,false),
(318,1,4,false,true,false),
(319,1,4,false,false,false),
(320,2,4,false,false,false),
(321,2,3,false,false,false),
(322,2,3,false,true,false),
(323,3,3,false,true,false),
(324,1,3,false,true,false),
(325,2,3,false,true,false),
(326,3,3,false,true,false),
(327,2,4,false,false,false),
(328,1,4,false,false,false),
(329,2,3,false,true,false),
(330,1,3,false,true,false),
(331,3,3,false,false,false),
(332,4,4,false,false,false),
(333,3,3,false,false,false),
(334,3,3,false,false,false),
(335,1,2,false,true,false),
(336,2,2,false,false,false),
(337,1,3,false,false,false),
(338,2,2,false,false,false),
(339,1,3,false,false,false),
(340,3,3,false,false,false),
(341,1,2,false,false,false),
(342,1,4,false,false,false),
(343,3,4,false,false,false),
(344,2,2,false,false,false),
(345,1,2,false,true,false),
(346,2,3,false,true,false),
(347,2,3,false,true,false),
(348,2,2,false,true,false),
(349,2,3,false,true,false),
(350,2,3,false,true,false),
(351,1,2,false,true,false),
(352,1,3,false,false,false),
(353,2,3,false,false,false),
(354,2,3,false,true,false),
(355,1,2,false,false,false),
(356,1,2,false,false,false),
(357,1,2,false,false,false),
(358,2,3,false,false,false),
(359,2,3,false,false,false),
(360,1,3,false,true,false),
(361,1,2,false,false,false),
(362,2,2,false,true,false),
(363,2,3,false,false,false),
(364,1,2,false,true,false),
(365,2,3,false,false,false),
(366,2,2,false,true,false),
(367,1,3,false,true,false),
(368,3,4,false,true,false),
(369,1,3,false,true,false),
(370,4,4,false,true,false),
(371,1,3,false,true,false),
(372,3,4,false,true,false),
(373,2,4,false,true,false),
(374,3,4,false,true,false),
(375,1,4,false,true,false),
(376,2,3,false,true,false),
(377,1,3,false,true,false),
(378,4,4,false,false,false),
(379,3,3,false,false,false),
(380,3,3,false,true,false),
(381,2,4,false,true,false),
(382,1,4,false,true,false),
(383,2,3,false,false,false),
(384,1,4,false,false,false),
(385,3,4,false,false,false),
(386,3,4,false,true,false),
(387,1,3,false,true,false),
(388,2,3,false,false,false),
(389,1,3,false,true,false),
(390,2,3,false,true,false),
(391,3,4,false,true,false),
(392,2,3,false,false,false),
(393,3,3,false,true,false),
(394,3,3,false,true,false),
(395,1,3,false,true,false),
(396,2,3,false,false,false),
(397,2,3,false,true,false),
(398,2,3,false,true,false),
(399,2,3,false,false,false),
(400,2,3,false,true,false),
(401,2,3,false,true,false),
(402,3,3,false,false,false),
(403,1,3,false,false,false),
(404,3,4,false,false,false),
(405,2,3,false,false,false),
(406,2,3,false,false,false),
(407,2,3,false,false,false),
(408,1,4,false,false,false),
(409,2,3,false,false,false),
(410,2,4,false,false,false),
(411,2,2,false,true,false),
(412,2,3,false,true,false),
(413,2,4,false,true,false),
(414,1,3,false,false,false),
(415,1,2,false,true,false),
(416,2,2,false,false,false),
(417,1,2,false,false,false),
(418,3,3,false,false,false),
(419,1,2,false,true,false),
(420,2,2,false,false,false),
(421,3,3,false,false,false),
(422,1,3,false,true,false),
(423,2,3,false,false,false),
(424,1,2,false,false,false),
(425,2,2,false,false,false),
(426,2,3,false,false,false),
(427,3,3,false,true,false),
(428,1,2,false,false,false),
(429,2,2,false,false,false),
(430,1,2,false,true,false),
(431,2,3,false,true,false),
(432,3,3,false,true,false),
(433,1,2,false,true,false),
(434,2,3,false,true,false),
(435,1,4,false,true,false),
(436,4,4,false,false,false),
(437,3,4,false,true,false),
(438,4,4,false,true,false),
(439,2,4,false,true,false),
(440,3,4,false,true,false),
(441,1,4,false,true,false),
(442,1,4,false,true,false),
(443,3,3,false,false,false),
(444,3,4,false,false,false),
(445,1,3,false,true,false),
(446,3,4,false,false,false),
(447,2,3,false,false,false),
(448,3,3,false,false,false),
(449,1,3,false,false,false),
(450,1,4,false,true,false),
(451,2,4,false,true,false),
(452,2,3,false,true,false),
(453,3,3,false,false,false),
(454,3,3,false,true,false),
(455,1,2,false,true,false),
(456,2,3,false,false,false),
(457,3,4,false,true,false),
(458,3,3,false,true,false),
(459,1,3,false,true,false),
(460,1,4,false,true,false),
(461,1,2,false,true,false),
(462,1,2,false,false,false),
(463,2,2,false,false,false),
(464,2,3,false,false,false),
(465,2,3,false,false,false),
(466,3,3,false,false,false),
(467,4,4,false,false,false),
(468,1,3,false,false,false),
(469,3,3,false,false,false),
(470,1,3,false,false,false),
(471,3,3,false,false,false),
(472,2,3,false,false,false),
(473,2,4,false,false,false),
(474,2,2,false,true,false),
(475,2,2,false,true,false),
(476,3,4,false,true,false),
(477,4,4,false,false,false),
(478,2,4,false,true,false),
(479,4,4,false,false,false),
(480,1,2,false,false,false),
(481,2,2,false,false,false),
(482,4,4,false,false,false),
(483,3,3,false,false,false),
(484,2,3,false,false,false),
(485,1,3,false,false,false),
(486,3,3,false,true,false),
(487,2,4,false,true,false),
(488,1,4,false,false,false),
(489,4,4,false,false,false),
(490,3,4,false,true,false),
(491,1,2,false,false,false),
(492,2,2,false,true,false),
(493,1,3,false,false,false),
(494,2,3,false,false,false),
(495,2,2,false,true,false),
(496,1,3,false,false,false),
(497,1,2,false,false,false),
(498,2,2,false,false,false),
(499,1,2,false,true,false),
(500,2,3,false,true,false),
(501,2,2,false,false,false),
(502,2,4,false,false,false),
(503,1,3,false,true,false),
(504,3,4,false,true,false),
(505,1,4,false,true,false),
(506,2,3,false,false,false),
(507,1,3,false,true,false),
(508,1,4,false,true,false),
(509,3,4,false,true,false),
(510,2,2,false,false,false),
(511,2,2,false,false,false),
(512,2,4,false,false,false),
(513,1,3,false,false,false),
(514,1,3,false,false,false),
(515,2,2,false,false,false),
(516,1,2,false,false,false),
(517,2,2,false,true,false),
(518,1,2,false,false,false),
(519,2,4,false,false,false),
(520,4,4,false,true,false),
(521,1,4,false,false,false),
(522,2,2,false,false,false),
(523,3,4,false,false,false),
(524,2,4,false,false,false),
(525,1,2,false,true,false),
(526,2,2,false,false,false),
(527,3,4,false,true,false),
(528,3,3,false,true,false),
(529,3,4,false,true,false),
(530,1,2,false,false,false),
(531,3,3,false,false,false),
(532,2,3,false,false,false),
(533,3,3,false,false,false),
(534,1,3,false,false,false),
(535,3,3,false,false,false),
(536,1,4,false,false,false),
(537,4,4,false,false,false),
(538,2,3,false,true,false),
(539,3,4,false,true,false),
(540,2,3,false,true,false),
(541,1,2,false,false,false),
(542,2,2,false,false,false),
(543,1,4,false,true,false),
(544,1,2,false,false,false),
(545,2,4,false,false,false),
(546,2,2,false,false,false),
(547,3,3,false,false,false),
(548,3,4,false,true,false),
(549,2,2,false,false,false),
(550,1,3,false,false,false),
(551,3,4,false,false,false),
(552,2,3,false,false,false),
(553,3,3,false,true,false),
(554,2,3,false,false,false),
(555,2,2,false,false,false),
(556,2,2,false,true,false),
(557,3,4,false,false,false),
(558,4,4,false,false,false),
(559,4,4,false,true,false),
(560,2,3,false,true,false),
(561,3,3,false,false,false),
(562,2,4,false,true,false),
(563,1,4,false,false,false),
(564,2,3,false,false,false),
(565,2,4,false,true,false),
(566,3,4,false,false,false),
(567,3,3,false,true,false),
(568,2,3,false,true,false),
(569,1,3,false,false,false),
(570,1,4,false,false,false),
(571,3,3,false,false,false),
(572,2,3,false,false,false),
(573,3,3,false,false,false),
(574,3,3,false,false,false),
(575,2,3,false,false,false),
(576,2,2,false,false,false),
(577,2,2,false,false,false),
(578,4,4,false,false,false),
(579,3,3,false,false,false),
(580,1,3,false,false,false),
(581,2,3,false,false,false),
(582,3,3,false,false,false),
(583,3,3,false,true,false),
(584,4,4,false,false,false),
(585,1,2,false,false,false),
(586,2,2,false,false,false),
(587,3,3,false,false,false),
(588,2,2,false,false,false),
(589,2,3,false,false,false),
(590,3,3,false,false,false),
(591,1,2,false,false,false),
(592,1,3,false,true,false),
(593,3,3,false,false,false),
(594,1,3,false,false,false),
(595,2,3,false,false,false),
(596,2,3,false,false,false),
(597,2,2,false,false,false),
(598,2,2,false,false,false),
(599,1,2,false,false,false),
(600,2,3,false,true,false);
create table course_exam.rounds (
 id uuid primary key, title text not null check(length(title) between 1 and 150),
 opens_at timestamptz not null, closes_at timestamptz not null check(closes_at>opens_at),
 created_by uuid not null, created_at timestamptz not null default now()
);
create table course_exam.assignments (
 round_id uuid not null references course_exam.rounds(id),
 student_id uuid not null, student_name text not null, student_code text not null, course text not null,
 license text not null check(license in ('A1','A','B','C1')),
 started_at timestamptz, deadline timestamptz, question_ids integer[],
 critical_id integer, answers jsonb not null default '{}'::jsonb,
 submitted_at timestamptz, score integer, passed boolean, critical_correct boolean,
 primary key(round_id,student_id)
);
create index on course_exam.assignments(student_id);
alter table course_exam.bank enable row level security;
alter table course_exam.rounds enable row level security;
alter table course_exam.assignments enable row level security;
revoke all on all tables in schema course_exam from public,anon,authenticated;

create function course_exam.license_key(p_class text) returns text language sql immutable set search_path='' as $$
 select case when upper(trim(p_class)) in ('A1','A','C1') then upper(trim(p_class))
 when upper(trim(p_class))='B' or upper(trim(p_class)) like 'B %' then 'B' end
$$;
create function course_exam.rules(p_class text) returns jsonb language sql immutable set search_path='' as $$
 select case p_class when 'A1' then '{"count":25,"minutes":19,"pass":21}'::jsonb
 when 'A' then '{"count":25,"minutes":19,"pass":23}'::jsonb
 when 'B' then '{"count":30,"minutes":20,"pass":27}'::jsonb
 when 'C1' then '{"count":35,"minutes":22,"pass":32}'::jsonb end
$$;
-- Called only after identity checks. Row lock serializes autosave and submission.
create function course_exam.finalize(p_round uuid,p_student uuid,p_now timestamptz)
returns void language plpgsql set search_path='' as $$
declare a course_exam.assignments%rowtype; v_score integer; v_critical boolean;
begin
 select * into a from course_exam.assignments where round_id=p_round and student_id=p_student for update;
 if not found or a.started_at is null or a.submitted_at is not null then return; end if;
 select count(*) filter(where (a.answers->>b.id::text)::integer=b.answer),
 coalesce(bool_or(b.id=a.critical_id and (a.answers->>b.id::text)::integer=b.answer),false)
 into v_score,v_critical from course_exam.bank b where b.id=any(a.question_ids);
 update course_exam.assignments set score=v_score,critical_correct=v_critical,
 passed=(v_score >= (course_exam.rules(a.license)->>'pass')::integer and v_critical),
 submitted_at=least(p_now,a.deadline)
 where round_id=p_round and student_id=p_student;
end $$;
create function course_exam.assignment_json(a course_exam.assignments,r course_exam.rounds,p_now timestamptz)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',r.id,'title',r.title,'opens_at',r.opens_at,'closes_at',r.closes_at,
 'student_id',a.student_id,'student_name',a.student_name,'student_code',a.student_code,'course',a.course,'license',a.license,
 'started_at',a.started_at,'deadline',a.deadline,'submitted_at',a.submitted_at,'score',a.score,'passed',a.passed,'critical_correct',a.critical_correct,
 'rules',course_exam.rules(a.license),
 'status',case when a.submitted_at is not null then case when a.passed then 'passed' else 'failed' end
 when p_now<r.opens_at then 'scheduled' when a.started_at is not null then 'started'
 when p_now>=r.closes_at then 'absent' else 'open' end)
$$;

-- Existing application authenticates through opaque session tokens, not Supabase Auth.
-- All public access is through this one checked RPC; internal tables are not exposed.
create function public.app_course_exam(p_token text,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_now timestamptz; v_me jsonb; v_student uuid; v_id uuid; v_ids uuid[]; v_open timestamptz; v_close timestamptz;
 v_title text; v_round course_exam.rounds%rowtype; v_a course_exam.assignments%rowtype;
 v_q integer; v_answer integer; v_total integer; v_critical integer; v_regular integer[]; v_questions integer[];
 v_rules jsonb; v_item record; v_data jsonb; v_result jsonb;
begin
 if p_action in ('admin_list','create','report') then
   v_me:=public.app_require_admin(p_token);
   v_now:=clock_timestamp();
   if p_action='admin_list' then
     for v_item in select round_id,student_id from course_exam.assignments where submitted_at is null and started_at is not null and deadline<=v_now loop
       perform course_exam.finalize(v_item.round_id,v_item.student_id,v_now);
     end loop;
     return jsonb_build_object('now',v_now,'students',coalesce((
       select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'code',s.student_code,'course',s.course,'license',course_exam.license_key(s.license_class),
       'eligible',course_exam.license_key(s.license_class) is not null and exists(select 1 from public.app_student_accounts a where a.student_id=s.id::text and a.active and a.account_type='student')) order by s.course,s.name) from public.students s where s.deleted_at is null
     ),'[]'::jsonb),'rounds',coalesce((
       select jsonb_agg(row order by row->>'opens_at' desc) from (
         select jsonb_build_object('id',r.id,'title',r.title,'opens_at',r.opens_at,'closes_at',r.closes_at,
         'status',case when v_now<r.opens_at then 'scheduled' when v_now>=r.closes_at then 'closed' else 'open' end,
         'total',count(a.student_id),'submitted',count(a.submitted_at),'passed',count(*) filter(where a.passed),
         'failed',count(*) filter(where a.passed=false),'absent',count(*) filter(where v_now>=r.closes_at and a.started_at is null)) as row
         from course_exam.rounds r join course_exam.assignments a on a.round_id=r.id group by r.id
       ) x
     ),'[]'::jsonb));
   elsif p_action='create' then
     v_id:=(p_data->>'id')::uuid;
     select * into v_round from course_exam.rounds where id=v_id;
     if found then
       if v_round.created_by::text is distinct from v_me->>'id' then raise exception 'Mã đợt không hợp lệ.'; end if;
       return jsonb_build_object('id',v_id,'created',false);
     end if;
     v_title:=trim(coalesce(p_data->>'title','')); v_open:=(p_data->>'opens_at')::timestamptz; v_close:=(p_data->>'closes_at')::timestamptz;
     if v_id is null or length(v_title)<1 or length(v_title)>150 or v_open is null or v_close is null or v_close<=v_now or v_close<=v_open then
       raise exception 'Tên và thời gian mở/đóng đề không hợp lệ.';
     end if;
     if jsonb_typeof(p_data->'students') is distinct from 'array' then raise exception 'Chọn học viên.'; end if;
     select array_agg(distinct x::uuid) into v_ids from jsonb_array_elements_text(p_data->'students') x;
     if coalesce(cardinality(v_ids),0) not between 1 and 500 then raise exception 'Chọn từ 1 đến 500 học viên.'; end if;
     if (select count(*) from public.students s where s.id=any(v_ids) and s.deleted_at is null and course_exam.license_key(s.license_class) is not null and exists(select 1 from public.app_student_accounts a where a.student_id=s.id::text and a.active and a.account_type='student'))<>cardinality(v_ids) then
       raise exception 'Có học viên không có tài khoản hoạt động hoặc hạng GPLX không hợp lệ.';
     end if;
     insert into course_exam.rounds(id,title,opens_at,closes_at,created_by) values(v_id,v_title,v_open,v_close,(v_me->>'id')::uuid) on conflict(id) do nothing;
     if not found then
       if not exists(select 1 from course_exam.rounds where id=v_id and created_by::text=v_me->>'id') then raise exception 'Mã đợt không hợp lệ.'; end if;
       return jsonb_build_object('id',v_id,'created',false);
     end if;
     insert into course_exam.assignments(round_id,student_id,student_name,student_code,course,license)
       select v_id,s.id,s.name,s.student_code,s.course,course_exam.license_key(s.license_class) from public.students s where s.id=any(v_ids);
     for v_item in select unnest(v_ids) as sid loop
       perform public.app_notify_student_v2(v_item.sid,'course-exam:'||v_id::text,'theory','blue','📋','Đợt kiểm tra khóa học: '||v_title,
       'Mở đề: '||to_char(v_open at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI')||' · Đóng đề: '||to_char(v_close at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI'),
       '/dot-kiem-tra.html','Xem đợt kiểm tra',v_open);
     end loop;
     return jsonb_build_object('id',v_id,'created',true);
   else
     v_id:=(p_data->>'id')::uuid;
     for v_item in select round_id,student_id from course_exam.assignments where round_id=v_id and started_at is not null and submitted_at is null and deadline<=v_now loop
       perform course_exam.finalize(v_item.round_id,v_item.student_id,v_now);
     end loop;
     select * into v_round from course_exam.rounds where id=v_id;
     if not found then raise exception 'Không tìm thấy đợt kiểm tra.'; end if;
     return jsonb_build_object('title',v_round.title,'rows',coalesce((select jsonb_agg(course_exam.assignment_json(a,v_round,v_now) order by a.student_name) from course_exam.assignments a where a.round_id=v_id),'[]'::jsonb));
   end if;
 end if;
 -- Student only, never a public theory or manager account.
 v_me:=public.app_student_me(p_token);
 if v_me->>'role' is distinct from 'student' or v_me->>'student_id' is null then raise exception 'Chỉ học viên được giao mới được tham gia.'; end if;
 v_student:=(v_me->>'student_id')::uuid;
 if not exists(select 1 from public.students where id=v_student and deleted_at is null) then raise exception 'Hồ sơ không hoạt động.'; end if;
 v_now:=clock_timestamp();
 if p_action='student_list' then
   for v_item in select round_id,student_id from course_exam.assignments where student_id=v_student and started_at is not null and submitted_at is null and deadline<=v_now loop
     perform course_exam.finalize(v_item.round_id,v_student,v_now);
   end loop;
   return jsonb_build_object('now',v_now,'rounds',coalesce((select jsonb_agg(course_exam.assignment_json(a,r,v_now) order by r.opens_at desc) from course_exam.assignments a join course_exam.rounds r on r.id=a.round_id where a.student_id=v_student),'[]'::jsonb));
 end if;
 if p_action not in ('start','answer','submit') then raise exception 'Thao tác không hợp lệ.'; end if;
 v_id:=(p_data->>'id')::uuid;
 select * into v_a from course_exam.assignments where round_id=v_id and student_id=v_student for update;
 if not found then raise exception 'Bạn không được giao đợt kiểm tra này.'; end if;
 select * into v_round from course_exam.rounds where id=v_id;
 v_now:=clock_timestamp();
 v_rules:=course_exam.rules(v_a.license);
 if v_a.started_at is null then
   if p_action<>'start' then raise exception 'Bài thi chưa bắt đầu.'; end if;
   if v_now<v_round.opens_at then raise exception 'Chưa đến giờ mở đề.'; end if;
   if v_now>=v_round.closes_at then raise exception 'Đợt kiểm tra đã đóng.'; end if;
   v_total:=(v_rules->>'count')::integer;
   select id into v_critical from course_exam.bank b where case when v_a.license in ('A1','A') then b.motorcycle and b.moto_critical else b.critical end order by random() limit 1;
   select array_agg(id) into v_regular from (select id from course_exam.bank b where case when v_a.license in ('A1','A') then b.motorcycle and not b.moto_critical else not b.critical end order by random() limit (v_total-1)) t;
   select array_agg(x order by random()) into v_questions from unnest(array_append(v_regular,v_critical)) x;
   if cardinality(v_questions)<>v_total or v_critical is null then raise exception 'Ngân hàng đề chưa đầy đủ.'; end if;
   update course_exam.assignments set started_at=v_now,deadline=least(v_round.closes_at,v_now+make_interval(mins=>(v_rules->>'minutes')::integer)),question_ids=v_questions,critical_id=v_critical where round_id=v_id and student_id=v_student returning * into v_a;
 end if;
 if v_a.submitted_at is null and v_now>=v_a.deadline then
   perform course_exam.finalize(v_id,v_student,v_now);
 elsif v_a.submitted_at is null and p_action='answer' then
   v_q:=(p_data->>'question')::integer;v_answer:=(p_data->>'answer')::integer;
   if v_q is null or not v_q=any(v_a.question_ids) or v_answer is null or not exists(select 1 from course_exam.bank b where b.id=v_q and v_answer between 1 and b.options) then raise exception 'Câu trả lời không hợp lệ.'; end if;
   update course_exam.assignments set answers=jsonb_set(answers,array[v_q::text],to_jsonb(v_answer),true) where round_id=v_id and student_id=v_student;
 elsif v_a.submitted_at is null and p_action='submit' then
   perform course_exam.finalize(v_id,v_student,v_now);
 end if;
 select * into v_a from course_exam.assignments where round_id=v_id and student_id=v_student;
 v_result:=course_exam.assignment_json(v_a,v_round,v_now);
 return v_result||jsonb_build_object('now',v_now,'question_ids',v_a.question_ids,'answers',v_a.answers,
 'elapsed',greatest(0,floor(extract(epoch from coalesce(v_a.submitted_at,v_now)-v_a.started_at)))::integer);
end $$;
revoke all on function public.app_course_exam(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.app_course_exam(text,text,jsonb) to anon,authenticated;
revoke all on all functions in schema course_exam from public,anon,authenticated;
