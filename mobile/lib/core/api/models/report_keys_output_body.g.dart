// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'report_keys_output_body.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

_ReportKeysOutputBody _$ReportKeysOutputBodyFromJson(
  Map<String, dynamic> json,
) => _ReportKeysOutputBody(
  items: (json['items'] as List<dynamic>?)
      ?.map((e) => ReportKeyBody.fromJson(e as Map<String, dynamic>))
      .toList(),
);

Map<String, dynamic> _$ReportKeysOutputBodyToJson(
  _ReportKeysOutputBody instance,
) => <String, dynamic>{'items': instance.items};
