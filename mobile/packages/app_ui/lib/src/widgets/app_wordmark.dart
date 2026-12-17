import 'package:app_ui/app_ui.dart';
import 'package:flutter_svg/flutter_svg.dart';

/// {@template app_wordmark}
/// The FREB logo: "freb" written slanted over an orange smile. The letters
/// are Tasco blue unless [color] is given, as white on Tasco blue while the
/// app loads; the smile stays orange. A screen reader hears [semanticLabel],
/// the product's name.
/// {@endtemplate}
class AppWordmark extends StatelessWidget {
  /// {@macro app_wordmark}
  const new({
    required this.semanticLabel,
    this.height = 40,
    this.color,
    super.key,
  });

  /// The product's name as read aloud.
  final String semanticLabel;

  /// How tall the logo is drawn, its smile included; its width follows.
  final double height;

  /// The letters' colour.
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return SvgPicture.asset(
      'assets/brand/wordmark.svg',
      package: 'app_ui',
      height: height,
      semanticsLabel: semanticLabel,
      // The letters are drawn in currentColor, so only they take the colour.
      theme: SvgTheme(
        currentColor: color ?? Theme.of(context).colorScheme.primary,
      ),
    );
  }
}
