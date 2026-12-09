// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'order_body.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

_OrderBody _$OrderBodyFromJson(Map<String, dynamic> json) => _OrderBody(
  canReportProblem: json['canReportProblem'] as bool,
  canReview: json['canReview'] as bool,
  checkoutId: json['checkoutId'] as String,
  createdAt: DateTime.parse(json['createdAt'] as String),
  customerName: json['customerName'] as String,
  customerPhone: json['customerPhone'] as String,
  discountVnd: (json['discountVnd'] as num).toInt(),
  id: json['id'] as String,
  lines: (json['lines'] as List<dynamic>)
      .map((e) => OrderLineBody.fromJson(e as Map<String, dynamic>))
      .toList(),
  number: json['number'] as String,
  payVnd: (json['payVnd'] as num).toInt(),
  seller: OrderSellerBody.fromJson(json['seller'] as Map<String, dynamic>),
  status: OrderBodyStatus.fromJson(json['status'] as String),
  totalVnd: (json['totalVnd'] as num).toInt(),
  windowEnd: DateTime.parse(json['windowEnd'] as String),
  windowStart: DateTime.parse(json['windowStart'] as String),
  access: json['access'] as String?,
  cancelReason: json['cancelReason'] as String?,
  cancelledAt: json['cancelledAt'] == null
      ? null
      : DateTime.parse(json['cancelledAt'] as String),
  collectedAt: json['collectedAt'] == null
      ? null
      : DateTime.parse(json['collectedAt'] as String),
  collectedBy: json['collectedBy'] == null
      ? null
      : OrderBodyCollectedBy.fromJson(json['collectedBy'] as String),
  handOverUntil: json['handOverUntil'] == null
      ? null
      : DateTime.parse(json['handOverUntil'] as String),
  messageCount: (json['messageCount'] as num?)?.toInt(),
  problem: json['problem'] == null
      ? null
      : ProblemBody.fromJson(json['problem'] as Map<String, dynamic>),
  promotion: json['promotion'] == null
      ? null
      : OrderPromotionBody.fromJson(json['promotion'] as Map<String, dynamic>),
  readyAt: json['readyAt'] == null
      ? null
      : DateTime.parse(json['readyAt'] as String),
  refuseNote: json['refuseNote'] as String?,
  refuseReason: json['refuseReason'] == null
      ? null
      : OrderBodyRefuseReason.fromJson(json['refuseReason'] as String),
  refusedAt: json['refusedAt'] == null
      ? null
      : DateTime.parse(json['refusedAt'] as String),
  review: json['review'] == null
      ? null
      : ReviewBody.fromJson(json['review'] as Map<String, dynamic>),
  unreadMessages: (json['unreadMessages'] as num?)?.toInt(),
);

Map<String, dynamic> _$OrderBodyToJson(_OrderBody instance) =>
    <String, dynamic>{
      'canReportProblem': instance.canReportProblem,
      'canReview': instance.canReview,
      'checkoutId': instance.checkoutId,
      'createdAt': instance.createdAt.toIso8601String(),
      'customerName': instance.customerName,
      'customerPhone': instance.customerPhone,
      'discountVnd': instance.discountVnd,
      'id': instance.id,
      'lines': instance.lines,
      'number': instance.number,
      'payVnd': instance.payVnd,
      'seller': instance.seller,
      'status': _$OrderBodyStatusEnumMap[instance.status]!,
      'totalVnd': instance.totalVnd,
      'windowEnd': instance.windowEnd.toIso8601String(),
      'windowStart': instance.windowStart.toIso8601String(),
      'access': instance.access,
      'cancelReason': instance.cancelReason,
      'cancelledAt': instance.cancelledAt?.toIso8601String(),
      'collectedAt': instance.collectedAt?.toIso8601String(),
      'collectedBy': _$OrderBodyCollectedByEnumMap[instance.collectedBy],
      'handOverUntil': instance.handOverUntil?.toIso8601String(),
      'messageCount': instance.messageCount,
      'problem': instance.problem,
      'promotion': instance.promotion,
      'readyAt': instance.readyAt?.toIso8601String(),
      'refuseNote': instance.refuseNote,
      'refuseReason': _$OrderBodyRefuseReasonEnumMap[instance.refuseReason],
      'refusedAt': instance.refusedAt?.toIso8601String(),
      'review': instance.review,
      'unreadMessages': instance.unreadMessages,
    };

const _$OrderBodyStatusEnumMap = {
  OrderBodyStatus.confirmed: 'confirmed',
  OrderBodyStatus.ready: 'ready',
  OrderBodyStatus.collected: 'collected',
  OrderBodyStatus.cancelled: 'cancelled',
  OrderBodyStatus.refused: 'refused',
  OrderBodyStatus.expired: 'expired',
  OrderBodyStatus.$unknown: r'$unknown',
};

const _$OrderBodyCollectedByEnumMap = {
  OrderBodyCollectedBy.seller: 'seller',
  OrderBodyCollectedBy.customer: 'customer',
  OrderBodyCollectedBy.$unknown: r'$unknown',
};

const _$OrderBodyRefuseReasonEnumMap = {
  OrderBodyRefuseReason.notSuitable: 'not_suitable',
  OrderBodyRefuseReason.wrongItems: 'wrong_items',
  OrderBodyRefuseReason.noAnswer: 'no_answer',
  OrderBodyRefuseReason.noShow: 'no_show',
  OrderBodyRefuseReason.valueLate: 'late',
  OrderBodyRefuseReason.soldOut: 'sold_out',
  OrderBodyRefuseReason.other: 'other',
  OrderBodyRefuseReason.withdrawn: 'withdrawn',
  OrderBodyRefuseReason.$unknown: r'$unknown',
};
